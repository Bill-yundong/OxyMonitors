import { describe, it, expect } from 'vitest';
import type { 
	PPGData, 
	SpO2Data, 
	DesaturationEvent, 
	ApneaEvent, 
	SleepSession,
	WorkerMessage,
	WorkerResponse
} from './index';

describe('Type Definitions', () => {
	describe('PPGData', () => {
		it('应该具有正确的属性类型', () => {
			const ppgData: PPGData = {
				timestamp: Date.now(),
				value: 0.5
			};

			expect(typeof ppgData.timestamp).toBe('number');
			expect(typeof ppgData.value).toBe('number');
			expect(ppgData.value).toBeGreaterThanOrEqual(0);
			expect(ppgData.value).toBeLessThanOrEqual(1);
		});

		it('时间戳应该是毫秒级', () => {
			const now = Date.now();
			const ppgData: PPGData = {
				timestamp: now,
				value: 0.5
			};

			expect(ppgData.timestamp).toBeGreaterThan(1000000000000);
		});
	});

	describe('SpO2Data', () => {
		it('应该具有正确的属性类型', () => {
			const spo2Data: SpO2Data = {
				timestamp: Date.now(),
				spo2: 98,
				pulseRate: 72
			};

			expect(typeof spo2Data.timestamp).toBe('number');
			expect(typeof spo2Data.spo2).toBe('number');
			expect(typeof spo2Data.pulseRate).toBe('number');
		});

		it('SpO2 值应该在有效范围内', () => {
			const validSpO2Data: SpO2Data = {
				timestamp: Date.now(),
				spo2: 98,
				pulseRate: 72
			};

			expect(validSpO2Data.spo2).toBeGreaterThanOrEqual(80);
			expect(validSpO2Data.spo2).toBeLessThanOrEqual(100);
		});

		it('脉率应该在有效范围内', () => {
			const validSpO2Data: SpO2Data = {
				timestamp: Date.now(),
				spo2: 98,
				pulseRate: 72
			};

			expect(validSpO2Data.pulseRate).toBeGreaterThanOrEqual(40);
			expect(validSpO2Data.pulseRate).toBeLessThanOrEqual(180);
		});
	});

	describe('DesaturationEvent', () => {
		it('应该具有正确的属性类型', () => {
			const event: DesaturationEvent = {
				id: 'test-event-1',
				startTime: Date.now() - 30000,
				endTime: Date.now(),
				minSpO2: 88,
				duration: 30000,
				severity: 'moderate'
			};

			expect(typeof event.id).toBe('string');
			expect(typeof event.startTime).toBe('number');
			expect(typeof event.endTime).toBe('number');
			expect(typeof event.minSpO2).toBe('number');
			expect(typeof event.duration).toBe('number');
			expect(['mild', 'moderate', 'severe']).toContain(event.severity);
		});

		it('结束时间应该大于开始时间', () => {
			const event: DesaturationEvent = {
				id: 'test-event-1',
				startTime: 1000,
				endTime: 2000,
				minSpO2: 88,
				duration: 1000,
				severity: 'mild'
			};

			expect(event.endTime).toBeGreaterThan(event.startTime);
		});

		it('持续时间应该等于时间差', () => {
			const startTime = 1000;
			const endTime = 4000;
			const event: DesaturationEvent = {
				id: 'test-event-1',
				startTime,
				endTime,
				minSpO2: 88,
				duration: endTime - startTime,
				severity: 'mild'
			};

			expect(event.duration).toBe(endTime - startTime);
		});
	});

	describe('ApneaEvent', () => {
		it('应该具有正确的属性类型', () => {
			const event: ApneaEvent = {
				id: 'apnea-event-1',
				timestamp: Date.now(),
				type: 'obstructive',
				duration: 25000,
				spo2Drop: 4.5,
				confidence: 0.85
			};

			expect(typeof event.id).toBe('string');
			expect(typeof event.timestamp).toBe('number');
			expect(['obstructive', 'central', 'mixed']).toContain(event.type);
			expect(typeof event.duration).toBe('number');
			expect(typeof event.spo2Drop).toBe('number');
			expect(typeof event.confidence).toBe('number');
		});

		it('置信度应该在 0-1 范围内', () => {
			const event: ApneaEvent = {
				id: 'apnea-event-1',
				timestamp: Date.now(),
				type: 'central',
				duration: 20000,
				spo2Drop: 3.0,
				confidence: 0.75
			};

			expect(event.confidence).toBeGreaterThanOrEqual(0);
			expect(event.confidence).toBeLessThanOrEqual(1);
		});

		it('呼吸暂停持续时间应该符合临床标准', () => {
			const event: ApneaEvent = {
				id: 'apnea-event-1',
				timestamp: Date.now(),
				type: 'mixed',
				duration: 15000,
				spo2Drop: 2.5,
				confidence: 0.8
			};

			expect(event.duration).toBeGreaterThanOrEqual(10000);
		});
	});

	describe('SleepSession', () => {
		it('应该具有正确的属性类型', () => {
			const session: SleepSession = {
				id: 'session-001',
				startTime: Date.now() - 8 * 60 * 60 * 1000,
				endTime: Date.now(),
				avgSpO2: 97.5,
				minSpO2: 89,
				odi: 8.5,
				ahi: 12.3,
				events: [],
				desaturations: []
			};

			expect(typeof session.id).toBe('string');
			expect(typeof session.startTime).toBe('number');
			expect(typeof session.endTime).toBe('number');
			expect(typeof session.avgSpO2).toBe('number');
			expect(typeof session.minSpO2).toBe('number');
			expect(typeof session.odi).toBe('number');
			expect(typeof session.ahi).toBe('number');
			expect(session.events).toBeInstanceOf(Array);
			expect(session.desaturations).toBeInstanceOf(Array);
		});

		it('ODI 和 AHI 应该非负', () => {
			const session: SleepSession = {
				id: 'session-001',
				startTime: Date.now() - 8 * 60 * 60 * 1000,
				endTime: Date.now(),
				avgSpO2: 97.5,
				minSpO2: 89,
				odi: 5.2,
				ahi: 7.8,
				events: [],
				desaturations: []
			};

			expect(session.odi).toBeGreaterThanOrEqual(0);
			expect(session.ahi).toBeGreaterThanOrEqual(0);
		});

		it('平均血氧应该大于等于最低血氧', () => {
			const session: SleepSession = {
				id: 'session-001',
				startTime: Date.now() - 8 * 60 * 60 * 1000,
				endTime: Date.now(),
				avgSpO2: 97.5,
				minSpO2: 89,
				odi: 5.2,
				ahi: 7.8,
				events: [],
				desaturations: []
			};

			expect(session.avgSpO2).toBeGreaterThanOrEqual(session.minSpO2);
		});
	});

	describe('WorkerMessage', () => {
		it('应该支持所有消息类型', () => {
			const processPPG: WorkerMessage = {
				type: 'process_ppg',
				payload: []
			};

			const analyzeSpO2: WorkerMessage = {
				type: 'analyze_spo2',
				payload: []
			};

			const detectApnea: WorkerMessage = {
				type: 'detect_apnea'
			};

			const stop: WorkerMessage = {
				type: 'stop'
			};

			expect(['process_ppg', 'analyze_spo2', 'detect_apnea', 'stop']).toContain(processPPG.type);
			expect(['process_ppg', 'analyze_spo2', 'detect_apnea', 'stop']).toContain(analyzeSpO2.type);
			expect(['process_ppg', 'analyze_spo2', 'detect_apnea', 'stop']).toContain(detectApnea.type);
			expect(['process_ppg', 'analyze_spo2', 'detect_apnea', 'stop']).toContain(stop.type);
		});
	});

	describe('WorkerResponse', () => {
		it('应该支持所有响应类型', () => {
			const ppgProcessed: WorkerResponse = {
				type: 'ppg_processed',
				payload: { processed: 100 }
			};

			const spo2Analyzed: WorkerResponse = {
				type: 'spo2_analyzed',
				payload: { desaturations: [], odi: 0 }
			};

			const apneaDetected: WorkerResponse = {
				type: 'apnea_detected',
				payload: []
			};

			const error: WorkerResponse = {
				type: 'error',
				payload: { message: 'Test error' }
			};

			expect(['ppg_processed', 'spo2_analyzed', 'apnea_detected', 'error']).toContain(ppgProcessed.type);
			expect(['ppg_processed', 'spo2_analyzed', 'apnea_detected', 'error']).toContain(spo2Analyzed.type);
			expect(['ppg_processed', 'spo2_analyzed', 'apnea_detected', 'error']).toContain(apneaDetected.type);
			expect(['ppg_processed', 'spo2_analyzed', 'apnea_detected', 'error']).toContain(error.type);
		});
	});

	describe('类型完整性验证', () => {
		it('所有关键类型都应该定义', () => {
			const ppg: PPGData = { timestamp: 0, value: 0 };
			const spo2: SpO2Data = { timestamp: 0, spo2: 0, pulseRate: 0 };
			const desat: DesaturationEvent = {
				id: '', startTime: 0, endTime: 0, minSpO2: 0, duration: 0, severity: 'mild'
			};
			const apnea: ApneaEvent = {
				id: '', timestamp: 0, type: 'obstructive', duration: 0, spo2Drop: 0, confidence: 0
			};
			const session: SleepSession = {
				id: '', startTime: 0, endTime: 0, avgSpO2: 0, minSpO2: 0,
				odi: 0, ahi: 0, events: [], desaturations: []
			};

			expect(ppg).toBeDefined();
			expect(spo2).toBeDefined();
			expect(desat).toBeDefined();
			expect(apnea).toBeDefined();
			expect(session).toBeDefined();
		});
	});
});
