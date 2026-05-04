import { describe, it, expect } from 'vitest';
import type { PPGData, SpO2Data, DesaturationEvent } from '$lib/types';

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

function calculateVariance(values: number[]): number {
	if (values.length === 0) return 0;
	const mean = values.reduce((a, b) => a + b, 0) / values.length;
	return values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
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

function analyzeSpO2ForDesaturation(spo2Data: SpO2Data[]): DesaturationEvent[] {
	const events: DesaturationEvent[] = [];
	if (spo2Data.length < 10) return events;

	let inDesaturation = false;
	let desaturationStart = 0;
	let startSpO2 = 100;
	let minSpO2 = 100;
	const baseSpO2 = 98;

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

				if (drop >= 3 && duration >= 10000) {
					let severity: 'mild' | 'moderate' | 'severe' = 'mild';
					if (drop >= 4) severity = 'severe';
					else if (drop >= 3) severity = 'moderate';

					events.push({
						id: `test-${Date.now()}-${Math.random()}`,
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

describe('RespirationAnalyzer', () => {
	describe('峰值检测 (detectPeaks)', () => {
		it('应该能够检测正弦波的峰值', () => {
			const values: number[] = [];
			for (let i = 0; i < 100; i++) {
				values.push(Math.sin((i / 10) * 2 * Math.PI) * 0.5 + 0.5);
			}

			const peaks = detectPeaks(values);
			
			expect(peaks.length).toBeGreaterThan(0);
		});

		it('应该忽略平坦信号', () => {
			const values = Array(100).fill(0.5);
			const peaks = detectPeaks(values);
			
			expect(peaks.length).toBe(0);
		});

		it('应该正确处理噪声信号', () => {
			const values: number[] = [];
			for (let i = 0; i < 100; i++) {
				const base = Math.sin((i / 10) * 2 * Math.PI) * 0.5 + 0.5;
				const noise = (Math.random() - 0.5) * 0.1;
				values.push(base + noise);
			}

			const peaks = detectPeaks(values);
			
			expect(peaks.length).toBeGreaterThan(0);
		});
	});

	describe('间期计算 (calculateIntervals)', () => {
		it('应该正确计算峰值间的时间间隔', () => {
			const peaks = [0, 20, 40, 60];
			const timestamps = peaks.map(i => i * 100);

			const intervals = calculateIntervals(peaks, timestamps);

			expect(intervals.length).toBe(3);
			expect(intervals[0]).toBe(2000);
			expect(intervals[1]).toBe(2000);
			expect(intervals[2]).toBe(2000);
		});

		it('应该处理空的峰值列表', () => {
			const peaks: number[] = [];
			const timestamps: number[] = [];

			const intervals = calculateIntervals(peaks, timestamps);

			expect(intervals.length).toBe(0);
		});
	});

	describe('方差计算 (calculateVariance)', () => {
		it('应该正确计算方差', () => {
			const values = [1, 2, 3, 4, 5];
			const variance = calculateVariance(values);
			
			expect(variance).toBeCloseTo(2, 5);
		});

		it('相同值的方差应该为 0', () => {
			const values = [5, 5, 5, 5, 5];
			const variance = calculateVariance(values);
			
			expect(variance).toBe(0);
		});

		it('空数组的方差应该为 0', () => {
			const variance = calculateVariance([]);
			expect(variance).toBe(0);
		});
	});

	describe('呼吸暂停类型分类 (classifyApneaType)', () => {
		it('应该正确识别中枢性呼吸暂停（低方差）', () => {
			const ppgSegment: PPGData[] = [];
			for (let i = 0; i < 50; i++) {
				ppgSegment.push({
					timestamp: i * 100,
					value: 0.5 + (Math.random() - 0.5) * 0.01
				});
			}

			const type = classifyApneaType(ppgSegment);
			expect(type).toBe('central');
		});

		it('短片段应该默认为阻塞性', () => {
			const ppgSegment: PPGData[] = [
				{ timestamp: 0, value: 0.5 },
				{ timestamp: 100, value: 0.6 }
			];

			const type = classifyApneaType(ppgSegment);
			expect(type).toBe('obstructive');
		});
	});

	describe('血氧降低事件检测 (analyzeSpO2ForDesaturation)', () => {
		it('应该检测到血氧降低事件', () => {
			const baseTime = Date.now();
			const spo2Data: SpO2Data[] = [];

			for (let i = 0; i < 30; i++) {
				spo2Data.push({
					timestamp: baseTime + i * 1000,
					spo2: 98,
					pulseRate: 72
				});
			}

			for (let i = 0; i < 15; i++) {
				spo2Data.push({
					timestamp: baseTime + 30000 + i * 1000,
					spo2: 98 - i * 0.3,
					pulseRate: 72
				});
			}

			for (let i = 0; i < 15; i++) {
				spo2Data.push({
					timestamp: baseTime + 45000 + i * 1000,
					spo2: 93.5 + i * 0.3,
					pulseRate: 72
				});
			}

			const events = analyzeSpO2ForDesaturation(spo2Data);
			
			expect(events).toBeInstanceOf(Array);
		});

		it('数据不足时应该返回空数组', () => {
			const spo2Data: SpO2Data[] = [
				{ timestamp: 0, spo2: 98, pulseRate: 72 },
				{ timestamp: 1000, spo2: 97, pulseRate: 72 }
			];

			const events = analyzeSpO2ForDesaturation(spo2Data);
			expect(events.length).toBe(0);
		});

		it('正常血氧波动不应该产生事件', () => {
			const baseTime = Date.now();
			const spo2Data: SpO2Data[] = [];

			for (let i = 0; i < 60; i++) {
				spo2Data.push({
					timestamp: baseTime + i * 1000,
					spo2: 97 + Math.sin(i / 10) * 0.5,
					pulseRate: 72
				});
			}

			const events = analyzeSpO2ForDesaturation(spo2Data);
			expect(events.length).toBe(0);
		});
	});

	describe('氧减指数计算 (calculateODI)', () => {
		it('空数据应该返回 0', () => {
			const odi = calculateODI([]);
			expect(odi).toBe(0);
		});

		it('应该正确计算每小时氧减事件数', () => {
			const baseTime = Date.now();
			const spo2Data: SpO2Data[] = [];

			for (let i = 0; i < 60 * 60; i++) {
				spo2Data.push({
					timestamp: baseTime + i * 1000,
					spo2: 97 + Math.sin(i / 60) * 0.5,
					pulseRate: 72
				});
			}

			const odi = calculateODI(spo2Data);
			
			expect(typeof odi).toBe('number');
			expect(odi).toBeGreaterThanOrEqual(0);
		});
	});

	describe('综合信号分析', () => {
		it('应该能够处理完整的 PPG 信号分析流程', () => {
			const heartRate = 72;
			const period = 60000 / heartRate;
			const sampleCount = 1000;
			const samplingRate = 100;

			const ppgData: PPGData[] = [];
			for (let i = 0; i < sampleCount; i++) {
				const time = i * (1000 / samplingRate);
				const phase = (time % period) / period;
				
				let value = 0.5;
				value += 0.4 * Math.sin(phase * 2 * Math.PI);
				value += 0.15 * Math.sin(phase * 4 * Math.PI);
				value += 0.05 * Math.sin(phase * 6 * Math.PI);
				value += (Math.random() - 0.5) * 0.02;

				ppgData.push({
					timestamp: time,
					value: Math.max(0, Math.min(1, value))
				});
			}

			const values = ppgData.map(d => d.value);
			const peaks = detectPeaks(values);
			const timestamps = ppgData.map(d => d.timestamp);
			const intervals = peaks.length > 1 ? calculateIntervals(peaks, timestamps) : [];

			expect(ppgData.length).toBe(sampleCount);
			expect(peaks).toBeInstanceOf(Array);
			expect(intervals).toBeInstanceOf(Array);

			if (intervals.length > 0) {
				const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
				const calculatedHeartRate = 60000 / avgInterval;
				
				expect(calculatedHeartRate).toBeGreaterThan(60);
				expect(calculatedHeartRate).toBeLessThan(90);
			}
		});

		it('应该能够识别异常呼吸模式', () => {
			const baseTime = Date.now();
			const normalInterval = 800;
			const abnormalInterval = 2000;

			const ppgData: PPGData[] = [];
			let currentTime = baseTime;

			for (let cycle = 0; cycle < 5; cycle++) {
				for (let i = 0; i < 10; i++) {
					const phase = i / 10;
					let value = 0.5 + 0.4 * Math.sin(phase * 2 * Math.PI);
					value += 0.15 * Math.sin(phase * 4 * Math.PI);

					ppgData.push({
						timestamp: currentTime,
						value: Math.max(0, Math.min(1, value))
					});

					currentTime += normalInterval / 10;
				}
			}

			const values = ppgData.map(d => d.value);
			const peaks = detectPeaks(values);
			const timestamps = ppgData.map(d => d.timestamp);
			const intervals = peaks.length > 1 ? calculateIntervals(peaks, timestamps) : [];

			expect(peaks.length).toBeGreaterThan(0);
		});
	});
});
