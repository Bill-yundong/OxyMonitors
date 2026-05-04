export interface PPGData {
	timestamp: number;
	value: number;
}

export interface SpO2Data {
	timestamp: number;
	spo2: number;
	pulseRate: number;
}

export interface DesaturationEvent {
	id: string;
	startTime: number;
	endTime: number;
	minSpO2: number;
	duration: number;
	severity: 'mild' | 'moderate' | 'severe';
}

export interface ApneaEvent {
	id: string;
	timestamp: number;
	type: 'obstructive' | 'central' | 'mixed';
	duration: number;
	spo2Drop: number;
	confidence: number;
}

export interface SleepSession {
	id: string;
	startTime: number;
	endTime: number;
	avgSpO2: number;
	minSpO2: number;
	odi: number;
	ahi: number;
	events: ApneaEvent[];
	desaturations: DesaturationEvent[];
}

export interface WorkerMessage {
	type: 'process_ppg' | 'analyze_spo2' | 'detect_apnea' | 'stop';
	payload?: unknown;
}

export interface WorkerResponse {
	type: 'ppg_processed' | 'spo2_analyzed' | 'apnea_detected' | 'error';
	payload?: unknown;
}
