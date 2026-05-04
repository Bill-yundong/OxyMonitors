import type { PPGData, SpO2Data, ApneaEvent, DesaturationEvent, WorkerMessage, WorkerResponse } from '$lib/types';

interface AnalysisState {
	ppgBuffer: PPGData[];
	spo2Buffer: SpO2Data[];
	isRunning: boolean;
	analysisInterval: number | null;
}

const state: AnalysisState = {
	ppgBuffer: [],
	spo2Buffer: [],
	isRunning: false,
	analysisInterval: null
};

const CONFIG = {
	bufferSize: 1000,
	analysisWindow: 60000,
	minApneaDuration: 10000,
	maxApneaDuration: 120000,
	desaturationThreshold: 3,
	severeDesaturationThreshold: 4,
	moderateDesaturationThreshold: 3,
	mildDesaturationThreshold: 2,
	samplingRate: 100
};

function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function analyzePPGForApnea(ppgData: PPGData[]): ApneaEvent[] {
	const events: ApneaEvent[] = [];
	if (ppgData.length < 100) return events;

	const values = ppgData.map(d => d.value);
	const timestamps = ppgData.map(d => d.timestamp);
	
	const peaks = detectPeaks(values);
	const intervals = calculateIntervals(peaks, timestamps);
	
	if (intervals.length < 2) return events;

	const meanInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
	const stdInterval = Math.sqrt(
		intervals.reduce((a, b) => a + Math.pow(b - meanInterval, 2), 0) / intervals.length
	);

	let inApnea = false;
	let apneaStart = 0;
	let currentPeakCount = 0;
	let apneaStartValue = 0;

	for (let i = 0; i < peaks.length; i++) {
		const peakIndex = peaks[i];
		const peakValue = values[peakIndex];
		const peakTime = timestamps[peakIndex];

		if (i > 0) {
			const interval = intervals[i - 1];
			const zScore = Math.abs(interval - meanInterval) / (stdInterval || 1);

			if (zScore > 2.5 && interval > minApneaDuration) {
				if (!inApnea) {
					inApnea = true;
					apneaStart = timestamps[peaks[i - 1]];
					apneaStartValue = values[peaks[i - 1]];
					currentPeakCount = 0;
				}
				currentPeakCount++;
			} else if (inApnea) {
				const apneaDuration = peakTime - apneaStart;
				
				if (apneaDuration >= minApneaDuration && apneaDuration <= maxApneaDuration) {
					const valueDrop = apneaStartValue - peakValue;
					const confidence = Math.min(0.95, 0.5 + (zScore * 0.15));
					
					const apneaType = classifyApneaType(ppgData.slice(
						ppgData.findIndex(d => d.timestamp >= apneaStart),
						ppgData.findIndex(d => d.timestamp >= peakTime)
					));

					events.push({
						id: generateId(),
						timestamp: apneaStart,
						type: apneaType,
						duration: apneaDuration,
						spo2Drop: valueDrop,
						confidence
					});
				}
				
				inApnea = false;
				currentPeakCount = 0;
			}
		}
	}

	return events;
}

function detectPeaks(values: number[]): number[] {
	const peaks: number[] = [];
	const windowSize = 15;
	const threshold = 0.6;

	for (let i = windowSize; i < values.length - windowSize; i++) {
		const window = values.slice(i - windowSize, i + windowSize + 1);
		const maxVal = Math.max(...window);
		const minVal = Math.min(...window);
		const range = maxVal - minVal;

		if (range === 0) continue;

		const normalized = (values[i] - minVal) / range;
		const isLocalMax = values[i] === maxVal;
		const isAboveThreshold = normalized > threshold;

		if (isLocalMax && isAboveThreshold) {
			if (peaks.length === 0 || i - peaks[peaks.length - 1] > 10) {
				peaks.push(i);
			}
		}
	}

	return peaks;
}

function calculateIntervals(peaks: number[], timestamps: number[]): number[] {
	const intervals: number[] = [];
	for (let i = 1; i < peaks.length; i++) {
		intervals.push(timestamps[peaks[i]] - timestamps[peaks[i - 1]]);
	}
	return intervals;
}

function classifyApneaType(ppgSegment: PPGData[]): 'obstructive' | 'central' | 'mixed' {
	if (ppgSegment.length < 20) return 'obstructive';

	const values = ppgSegment.map(d => d.value);
	const firstHalf = values.slice(0, Math.floor(values.length / 2));
	const secondHalf = values.slice(Math.floor(values.length / 2));

	const firstVariance = calculateVariance(firstHalf);
	const secondVariance = calculateVariance(secondHalf);
	const totalVariance = calculateVariance(values);

	if (totalVariance < 0.01) {
		return 'central';
	}

	if (firstVariance > 0.05 && secondVariance < 0.02) {
		return 'obstructive';
	}

	if (firstVariance < 0.02 && secondVariance > 0.05) {
		return 'mixed';
	}

	return 'obstructive';
}

function calculateVariance(values: number[]): number {
	if (values.length === 0) return 0;
	const mean = values.reduce((a, b) => a + b, 0) / values.length;
	return values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
}

function analyzeSpO2ForDesaturation(spo2Data: SpO2Data[]): DesaturationEvent[] {
	const events: DesaturationEvent[] = [];
	if (spo2Data.length < 10) return events;

	let inDesaturation = false;
	let desaturationStart = 0;
	let startSpO2 = 100;
	let minSpO2 = 100;

	for (let i = 1; i < spo2Data.length; i++) {
		const current = spo2Data[i];
		const previous = spo2Data[i - 1];

		if (!inDesaturation) {
			if (current.spo2 < previous.spo2 - 1) {
				inDesaturation = true;
				desaturationStart = previous.timestamp;
				startSpO2 = previous.spo2;
				minSpO2 = current.spo2;
			}
		} else {
			minSpO2 = Math.min(minSpO2, current.spo2);

			if (current.spo2 > previous.spo2 + 1 || i === spo2Data.length - 1) {
				const drop = startSpO2 - minSpO2;
				const duration = current.timestamp - desaturationStart;

				if (drop >= CONFIG.desaturationThreshold && duration >= 10000) {
					let severity: 'mild' | 'moderate' | 'severe' = 'mild';
					if (drop >= CONFIG.severeDesaturationThreshold) {
						severity = 'severe';
					} else if (drop >= CONFIG.moderateDesaturationThreshold) {
						severity = 'moderate';
					}

					events.push({
						id: generateId(),
						startTime: desaturationStart,
						endTime: current.timestamp,
						minSpO2,
						duration,
						severity
					});
				}

				inDesaturation = false;
			}
		}
	}

	return events;
}

function calculateODI(spo2Data: SpO2Data[], windowMinutes: number = 60): number {
	if (spo2Data.length === 0) return 0;

	const desaturations = analyzeSpO2ForDesaturation(spo2Data);
	const startTime = spo2Data[0].timestamp;
	const endTime = spo2Data[spo2Data.length - 1].timestamp;
	const durationHours = (endTime - startTime) / (1000 * 60 * 60);

	return durationHours > 0 ? desaturations.length / durationHours : 0;
}

function processPPGData(data: PPGData[]): void {
	state.ppgBuffer.push(...data);
	if (state.ppgBuffer.length > CONFIG.bufferSize) {
		state.ppgBuffer = state.ppgBuffer.slice(-CONFIG.bufferSize);
	}
}

function processSpO2Data(data: SpO2Data[]): void {
	state.spo2Buffer.push(...data);
	if (state.spo2Buffer.length > CONFIG.bufferSize / 10) {
		state.spo2Buffer = state.spo2Buffer.slice(-Math.floor(CONFIG.bufferSize / 10));
	}
}

function performAnalysis(): void {
	if (state.ppgBuffer.length > 100) {
		const apneaEvents = analyzePPGForApnea(state.ppgBuffer);
		if (apneaEvents.length > 0) {
			self.postMessage({
				type: 'apnea_detected',
				payload: apneaEvents
			});
		}
	}

	if (state.spo2Buffer.length > 10) {
		const desaturationEvents = analyzeSpO2ForDesaturation(state.spo2Buffer);
		const odi = calculateODI(state.spo2Buffer);
		
		if (desaturationEvents.length > 0 || odi > 0) {
			self.postMessage({
				type: 'spo2_analyzed',
				payload: {
					desaturations: desaturationEvents,
					odi
				}
			});
		}
	}
}

function startAnalysis(): void {
	if (state.isRunning) return;
	state.isRunning = true;
	state.analysisInterval = self.setInterval(performAnalysis, 5000);
}

function stopAnalysis(): void {
	state.isRunning = false;
	if (state.analysisInterval !== null) {
		self.clearInterval(state.analysisInterval);
		state.analysisInterval = null;
	}
}

self.onmessage = function(event: MessageEvent<WorkerMessage>) {
	const { type, payload } = event.data;

	try {
		switch (type) {
			case 'process_ppg':
				if (payload && Array.isArray(payload)) {
					processPPGData(payload as PPGData[]);
					self.postMessage({ type: 'ppg_processed', payload: { processed: (payload as PPGData[]).length } });
				}
				break;

			case 'analyze_spo2':
				if (payload && Array.isArray(payload)) {
					processSpO2Data(payload as SpO2Data[]);
				}
				break;

			case 'detect_apnea':
				startAnalysis();
				break;

			case 'stop':
				stopAnalysis();
				break;

			default:
				self.postMessage({ type: 'error', payload: { message: 'Unknown message type' } });
		}
	} catch (error) {
		self.postMessage({ type: 'error', payload: { message: (error as Error).message } });
	}
};

export {};
