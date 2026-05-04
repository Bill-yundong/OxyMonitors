import { openDB, type IDBPDatabase } from 'idb';
import type { PPGData, SpO2Data, SleepSession, ApneaEvent, DesaturationEvent } from '$lib/types';

const DB_NAME = 'OxyMonitorsDB';
const DB_VERSION = 1;

interface OxyMonitorsDB {
	ppgData: PPGData;
	spo2Data: SpO2Data;
	sessions: SleepSession;
	events: ApneaEvent;
	desaturations: DesaturationEvent;
}

let db: IDBPDatabase<OxyMonitorsDB> | null = null;

export async function initDatabase(): Promise<IDBPDatabase<OxyMonitorsDB>> {
	if (db) return db;

	db = await openDB<OxyMonitorsDB>(DB_NAME, DB_VERSION, {
		upgrade(database) {
			if (!database.objectStoreNames.contains('ppgData')) {
				const ppgStore = database.createObjectStore('ppgData', { keyPath: 'timestamp' });
				ppgStore.createIndex('timestamp', 'timestamp', { unique: true });
			}

			if (!database.objectStoreNames.contains('spo2Data')) {
				const spo2Store = database.createObjectStore('spo2Data', { keyPath: 'timestamp' });
				spo2Store.createIndex('timestamp', 'timestamp', { unique: true });
			}

			if (!database.objectStoreNames.contains('sessions')) {
				const sessionsStore = database.createObjectStore('sessions', { keyPath: 'id' });
				sessionsStore.createIndex('startTime', 'startTime', { unique: false });
				sessionsStore.createIndex('endTime', 'endTime', { unique: false });
			}

			if (!database.objectStoreNames.contains('events')) {
				const eventsStore = database.createObjectStore('events', { keyPath: 'id' });
				eventsStore.createIndex('timestamp', 'timestamp', { unique: false });
				eventsStore.createIndex('sessionId', 'sessionId', { unique: false });
			}

			if (!database.objectStoreNames.contains('desaturations')) {
				const desatStore = database.createObjectStore('desaturations', { keyPath: 'id' });
				desatStore.createIndex('startTime', 'startTime', { unique: false });
				desatStore.createIndex('sessionId', 'sessionId', { unique: false });
			}
		}
	});

	return db;
}

export async function addPPGData(data: PPGData): Promise<void> {
	const database = await initDatabase();
	await database.put('ppgData', data);
}

export async function addBulkPPGData(data: PPGData[]): Promise<void> {
	const database = await initDatabase();
	const tx = database.transaction('ppgData', 'readwrite');
	for (const item of data) {
		await tx.store.put(item);
	}
	await tx.done;
}

export async function getPPGDataRange(startTime: number, endTime: number): Promise<PPGData[]> {
	const database = await initDatabase();
	const index = database.transaction('ppgData').store.index('timestamp');
	const range = IDBKeyRange.bound(startTime, endTime);
	return await index.getAll(range);
}

export async function addSpO2Data(data: SpO2Data): Promise<void> {
	const database = await initDatabase();
	await database.put('spo2Data', data);
}

export async function addBulkSpO2Data(data: SpO2Data[]): Promise<void> {
	const database = await initDatabase();
	const tx = database.transaction('spo2Data', 'readwrite');
	for (const item of data) {
		await tx.store.put(item);
	}
	await tx.done;
}

export async function getSpO2DataRange(startTime: number, endTime: number): Promise<SpO2Data[]> {
	const database = await initDatabase();
	const index = database.transaction('spo2Data').store.index('timestamp');
	const range = IDBKeyRange.bound(startTime, endTime);
	return await index.getAll(range);
}

export async function createSession(session: SleepSession): Promise<string> {
	const database = await initDatabase();
	return await database.put('sessions', session);
}

export async function getSession(id: string): Promise<SleepSession | undefined> {
	const database = await initDatabase();
	return await database.get('sessions', id);
}

export async function getAllSessions(): Promise<SleepSession[]> {
	const database = await initDatabase();
	return await database.getAll('sessions');
}

export async function getSessionsByDateRange(startTime: number, endTime: number): Promise<SleepSession[]> {
	const database = await initDatabase();
	const index = database.transaction('sessions').store.index('startTime');
	const range = IDBKeyRange.bound(startTime, endTime);
	return await index.getAll(range);
}

export async function updateSession(session: SleepSession): Promise<void> {
	const database = await initDatabase();
	await database.put('sessions', session);
}

export async function addApneaEvent(event: ApneaEvent & { sessionId: string }): Promise<void> {
	const database = await initDatabase();
	await database.put('events', event);
}

export async function addDesaturationEvent(event: DesaturationEvent & { sessionId: string }): Promise<void> {
	const database = await initDatabase();
	await database.put('desaturations', event);
}

export async function clearOldData(olderThan: number): Promise<void> {
	const database = await initDatabase();
	
	const ppgTx = database.transaction('ppgData', 'readwrite');
	const ppgIndex = ppgTx.store.index('timestamp');
	const ppgRange = IDBKeyRange.upperBound(olderThan);
	for await (const cursor of ppgIndex.iterate(ppgRange)) {
		cursor.delete();
	}
	await ppgTx.done;

	const spo2Tx = database.transaction('spo2Data', 'readwrite');
	const spo2Index = spo2Tx.store.index('timestamp');
	const spo2Range = IDBKeyRange.upperBound(olderThan);
	for await (const cursor of spo2Index.iterate(spo2Range)) {
		cursor.delete();
	}
	await spo2Tx.done;
}

export async function closeDatabase(): Promise<void> {
	if (db) {
		db.close();
		db = null;
	}
}
