import { describe, it, expect, beforeEach } from 'vitest';
import { DataSimulator } from './dataSimulator';
import type { PPGData, SpO2Data, ApneaEvent, DesaturationEvent } from '$lib/types';

describe('DataSimulator', () => {
	let simulator: DataSimulator;

	beforeEach(() => {
		simulator = new DataSimulator();
	});

	describe('PPG 数据生成', () => {
		it('应该生成有效的 PPG 数据点', () => {
			const data = simulator.generatePPGData(1000);
			
			expect(data).toBeInstanceOf(Array);
			expect(data.length).toBeGreaterThan(0);
			
			data.forEach((point: PPGData) => {
				expect(point).toHaveProperty('timestamp');
				expect(point).toHaveProperty('value');
				expect(typeof point.timestamp).toBe('number');
				expect(typeof point.value).toBe('number');
				expect(point.value).toBeGreaterThanOrEqual(0);
				expect(point.value).toBeLessThanOrEqual(1);
			});
		});

		it('应该根据采样率生成正确数量的数据点', () => {
			const duration = 1000;
			const samplingRate = 100;
			const expectedPoints = Math.floor(duration / (1000 / samplingRate));
			
			const data = simulator.generatePPGData(duration);
			
			expect(data.length).toBe(expectedPoints);
		});

		it('PPG 值应该具有周期性变化', () => {
			const data = simulator.generatePPGData(5000);
			
			expect(data.length).toBeGreaterThan(10);
			
			const values = data.map(d => d.value);
			const minVal = Math.min(...values);
			const maxVal = Math.max(...values);
			
			expect(maxVal - minVal).toBeGreaterThan(0.1);
		});

		it('时间戳应该单调递增', () => {
			const data = simulator.generatePPGData(5000);
			
			for (let i = 1; i < data.length; i++) {
				expect(data[i].timestamp).toBeGreaterThan(data[i - 1].timestamp);
			}
		});
	});

	describe('SpO2 数据生成', () => {
		it('应该生成有效的 SpO2 数据点', () => {
			const data = simulator.generateSpO2Data(5000);
			
			expect(data).toBeInstanceOf(Array);
			expect(data.length).toBeGreaterThan(0);
			
			data.forEach((point: SpO2Data) => {
				expect(point).toHaveProperty('timestamp');
				expect(point).toHaveProperty('spo2');
				expect(point).toHaveProperty('pulseRate');
				expect(typeof point.timestamp).toBe('number');
				expect(typeof point.spo2).toBe('number');
				expect(typeof point.pulseRate).toBe('number');
				expect(point.spo2).toBeGreaterThanOrEqual(80);
				expect(point.spo2).toBeLessThanOrEqual(100);
				expect(point.pulseRate).toBeGreaterThanOrEqual(50);
				expect(point.pulseRate).toBeLessThanOrEqual(120);
			});
		});

		it('SpO2 值应该在正常生理范围内', () => {
			const data = simulator.generateSpO2Data(30000);
			
			const spo2Values = data.map(d => d.spo2);
			const avgSpO2 = spo2Values.reduce((a, b) => a + b, 0) / spo2Values.length;
			
			expect(avgSpO2).toBeGreaterThanOrEqual(90);
			expect(avgSpO2).toBeLessThanOrEqual(100);
		});
	});

	describe('睡眠会话数据生成', () => {
		it('应该生成完整的睡眠会话数据', () => {
			const sessionData = simulator.generateSleepSessionData(2);
			
			expect(sessionData).toHaveProperty('ppgData');
			expect(sessionData).toHaveProperty('spo2Data');
			expect(sessionData).toHaveProperty('apneaEvents');
			expect(sessionData).toHaveProperty('desaturationEvents');
			
			expect(sessionData.ppgData).toBeInstanceOf(Array);
			expect(sessionData.spo2Data).toBeInstanceOf(Array);
			expect(sessionData.apneaEvents).toBeInstanceOf(Array);
			expect(sessionData.desaturationEvents).toBeInstanceOf(Array);
		});

		it('2 小时会话应该生成预期数量的数据点', () => {
			const sessionData = simulator.generateSleepSessionData(2);
			
			const expectedPPGPoints = 2 * 60 * 60 * 100;
			const expectedSpO2Points = 2 * 60 * 60;
			
			expect(sessionData.ppgData.length).toBeCloseTo(expectedPPGPoints, -3);
			expect(sessionData.spo2Data.length).toBeCloseTo(expectedSpO2Points, -2);
		});
	});

	describe('事件检测模拟', () => {
		it('应该能够生成呼吸暂停事件', () => {
			simulator.generateSleepSessionData(4);
			const events = simulator.getApneaEvents();
			
			expect(events).toBeInstanceOf(Array);
			
			events.forEach((event: ApneaEvent) => {
				expect(event).toHaveProperty('id');
				expect(event).toHaveProperty('timestamp');
				expect(event).toHaveProperty('type');
				expect(event).toHaveProperty('duration');
				expect(event).toHaveProperty('spo2Drop');
				expect(event).toHaveProperty('confidence');
				
				expect(['obstructive', 'central', 'mixed']).toContain(event.type);
				expect(event.duration).toBeGreaterThanOrEqual(10000);
				expect(event.confidence).toBeGreaterThanOrEqual(0.7);
				expect(event.confidence).toBeLessThanOrEqual(0.95);
			});
		});

		it('应该能够生成血氧降低事件', () => {
			simulator.generateSleepSessionData(4);
			const events = simulator.getDesaturationEvents();
			
			expect(events).toBeInstanceOf(Array);
			
			events.forEach((event: DesaturationEvent) => {
				expect(event).toHaveProperty('id');
				expect(event).toHaveProperty('startTime');
				expect(event).toHaveProperty('endTime');
				expect(event).toHaveProperty('minSpO2');
				expect(event).toHaveProperty('duration');
				expect(event).toHaveProperty('severity');
				
				expect(['mild', 'moderate', 'severe']).toContain(event.severity);
				expect(event.endTime).toBeGreaterThan(event.startTime);
				expect(event.minSpO2).toBeLessThanOrEqual(95);
			});
		});
	});

	describe('重置功能', () => {
		it('reset 应该清除所有事件', () => {
			simulator.generateSleepSessionData(2);
			expect(simulator.getApneaEvents().length).toBeGreaterThanOrEqual(0);
			
			simulator.reset();
			
			expect(simulator.getApneaEvents().length).toBe(0);
			expect(simulator.getDesaturationEvents().length).toBe(0);
		});
	});
});
