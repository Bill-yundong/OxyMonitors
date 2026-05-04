import type { PPGData, SpO2Data, DesaturationEvent, ApneaEvent } from '$lib/types';

export class DataSimulator {
	private baseTime: number;
	private currentTime: number;
	private heartRate: number = 72;
	private baseSpO2: number = 98;
	private samplingRate: number = 100;
	private isApneaPhase: boolean = false;
	private apneaStartTime: number = 0;
	private apneaType: 'obstructive' | 'central' | 'mixed' = 'obstructive';
	private apneaEvents: ApneaEvent[] = [];
	private desaturationEvents: DesaturationEvent[] = [];
	private currentSpO2: number = 98;
	private inDesaturation: boolean = false;
	private desaturationStart: number = 0;
	private desaturationStartSpO2: number = 98;

	constructor() {
		this.baseTime = Date.now() - 8 * 60 * 60 * 1000;
		this.currentTime = this.baseTime;
	}

	generatePPGValue(timestamp: number): number {
		const time = timestamp - this.baseTime;
		const period = 60000 / this.heartRate;
		const phase = (time % period) / period;

		let baseValue = 0.5;

		baseValue += 0.4 * Math.sin(phase * 2 * Math.PI);
		baseValue += 0.15 * Math.sin(phase * 4 * Math.PI);
		baseValue += 0.05 * Math.sin(phase * 6 * Math.PI);

		baseValue += 0.03 * Math.sin(time / 4000 * 2 * Math.PI);

		if (this.isApneaPhase) {
			const apneaDuration = timestamp - this.apneaStartTime;
			const apneaProgress = Math.min(1, apneaDuration / 60000);

			if (this.apneaType === 'central') {
				baseValue *= (1 - apneaProgress * 0.8);
			} else if (this.apneaType === 'obstructive') {
				baseValue *= (1 - apneaProgress * 0.4);
				baseValue += 0.02 * Math.sin(time / 500 * 2 * Math.PI);
			} else {
				baseValue *= (1 - apneaProgress * 0.6);
			}
		}

		baseValue += (Math.random() - 0.5) * 0.02;

		return Math.max(0, Math.min(1, baseValue));
	}

	generateSpO2Value(timestamp: number): number {
		const time = timestamp - this.baseTime;

		this.currentSpO2 += (Math.random() - 0.5) * 0.3;

		const respirationCycle = Math.sin(time / 4000 * 2 * Math.PI);
		this.currentSpO2 += respirationCycle * 0.5;

		if (this.isApneaPhase) {
			const apneaDuration = timestamp - this.apneaStartTime;
			const dropRate = Math.min(0.05, apneaDuration / 10000 / 100);
			this.currentSpO2 -= dropRate;
		} else {
			if (this.currentSpO2 < this.baseSpO2) {
				this.currentSpO2 += (this.baseSpO2 - this.currentSpO2) * 0.01;
			}
		}

		this.currentSpO2 = Math.max(80, Math.min(100, this.currentSpO2));

		this.checkDesaturation(timestamp);

		return this.currentSpO2;
	}

	private checkDesaturation(timestamp: number): void {
		if (!this.inDesaturation && this.currentSpO2 < this.baseSpO2 - 2) {
			this.inDesaturation = true;
			this.desaturationStart = timestamp;
			this.desaturationStartSpO2 = this.currentSpO2 + 2;
		}

		if (this.inDesaturation && this.currentSpO2 > this.baseSpO2 - 1) {
			this.inDesaturation = false;
			const duration = timestamp - this.desaturationStart;
			const minSpO2 = this.currentSpO2;
			const drop = this.desaturationStartSpO2 - minSpO2;

			if (drop >= 3 && duration >= 10000) {
				let severity: 'mild' | 'moderate' | 'severe' = 'mild';
				if (drop >= 4) severity = 'severe';
				else if (drop >= 3) severity = 'moderate';

				this.desaturationEvents.push({
					id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
					startTime: this.desaturationStart,
					endTime: timestamp,
					minSpO2,
					duration,
					severity
				});
			}
		}
	}

	checkApneaPhase(timestamp: number): void {
		const time = timestamp - this.baseTime;
		const hours = time / (1000 * 60 * 60);

		if (!this.isApneaPhase) {
			const randomChance = Math.random();
			const sleepStageEffect = 1 + Math.sin(hours * Math.PI / 4) * 0.5;
			const chancePerSecond = 0.001 * sleepStageEffect;

			if (randomChance < chancePerSecond) {
				this.isApneaPhase = true;
				this.apneaStartTime = timestamp;

				const typeRoll = Math.random();
				if (typeRoll < 0.5) {
					this.apneaType = 'obstructive';
				} else if (typeRoll < 0.8) {
					this.apneaType = 'central';
				} else {
					this.apneaType = 'mixed';
				}
			}
		} else {
			const apneaDuration = timestamp - this.apneaStartTime;
			const baseDuration = 20000 + Math.random() * 40000;

			if (apneaDuration > baseDuration) {
				this.isApneaPhase = false;

				if (apneaDuration >= 10000) {
					this.apneaEvents.push({
						id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
						timestamp: this.apneaStartTime,
						type: this.apneaType,
						duration: apneaDuration,
						spo2Drop: Math.max(0, this.baseSpO2 - this.currentSpO2),
						confidence: 0.7 + Math.random() * 0.25
					});
				}
			}
		}
	}

	generatePPGData(durationMs: number = 5000): PPGData[] {
		const data: PPGData[] = [];
		const sampleInterval = 1000 / this.samplingRate;
		const numSamples = Math.floor(durationMs / sampleInterval);

		for (let i = 0; i < numSamples; i++) {
			const timestamp = this.currentTime + i * sampleInterval;
			this.checkApneaPhase(timestamp);
			data.push({
				timestamp,
				value: this.generatePPGValue(timestamp)
			});
		}

		this.currentTime += durationMs;
		return data;
	}

	generateSpO2Data(durationMs: number = 1000): SpO2Data[] {
		const data: SpO2Data[] = [];
		const sampleInterval = 1000;
		const numSamples = Math.floor(durationMs / sampleInterval);

		for (let i = 0; i < numSamples; i++) {
			const timestamp = this.currentTime + i * sampleInterval;
			this.checkApneaPhase(timestamp);
			const spo2 = this.generateSpO2Value(timestamp);
			const pulseVariation = Math.sin((timestamp - this.baseTime) / 10000 * 2 * Math.PI) * 3;
			
			data.push({
				timestamp,
				spo2,
				pulseRate: this.heartRate + pulseVariation + (Math.random() - 0.5) * 2
			});
		}

		this.currentTime += durationMs;
		return data;
	}

	generateSleepSessionData(hours: number = 8): {
		ppgData: PPGData[];
		spo2Data: SpO2Data[];
		apneaEvents: ApneaEvent[];
		desaturationEvents: DesaturationEvent[];
	} {
		this.baseTime = Date.now() - hours * 60 * 60 * 1000;
		this.currentTime = this.baseTime;
		this.currentSpO2 = this.baseSpO2;
		this.apneaEvents = [];
		this.desaturationEvents = [];
		this.isApneaPhase = false;
		this.inDesaturation = false;

		const ppgData: PPGData[] = [];
		const spo2Data: SpO2Data[] = [];

		const durationMs = hours * 60 * 60 * 1000;
		const chunkSize = 60000;

		for (let elapsed = 0; elapsed < durationMs; elapsed += chunkSize) {
			ppgData.push(...this.generatePPGData(Math.min(chunkSize, durationMs - elapsed)));
			this.currentTime -= Math.min(chunkSize, durationMs - elapsed);
			spo2Data.push(...this.generateSpO2Data(Math.min(chunkSize, durationMs - elapsed)));
		}

		return {
			ppgData,
			spo2Data,
			apneaEvents: this.apneaEvents,
			desaturationEvents: this.desaturationEvents
		};
	}

	getApneaEvents(): ApneaEvent[] {
		return [...this.apneaEvents];
	}

	getDesaturationEvents(): DesaturationEvent[] {
		return [...this.desaturationEvents];
	}

	reset(): void {
		this.baseTime = Date.now() - 8 * 60 * 60 * 1000;
		this.currentTime = this.baseTime;
		this.currentSpO2 = this.baseSpO2;
		this.apneaEvents = [];
		this.desaturationEvents = [];
		this.isApneaPhase = false;
		this.inDesaturation = false;
	}
}

export const simulator = new DataSimulator();
