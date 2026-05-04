<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import PPGChart from '$lib/components/PPGChart.svelte';
	import SpO2Chart from '$lib/components/SpO2Chart.svelte';
	import ODIDisplay from '$lib/components/ODIDisplay.svelte';
	import { DataSimulator } from '$lib/utils/dataSimulator';
	import type { 
		PPGData, 
		SpO2Data, 
		DesaturationEvent, 
		ApneaEvent, 
		SleepSession 
	} from '$lib/types';
	import { 
		initDatabase, 
		addBulkPPGData, 
		addBulkSpO2Data, 
		createSession,
		getAllSessions,
		closeDatabase 
	} from '$lib/storage/database';

	let isMonitoring = false;
	let isLoading = false;
	let showHistory = false;

	let ppgData: PPGData[] = [];
	let spo2Data: SpO2Data[] = [];
	let desaturationEvents: DesaturationEvent[] = [];
	let apneaEvents: ApneaEvent[] = [];
	let historicalSessions: SleepSession[] = [];
	let hoverInfo: { spo2: number; pulseRate: number; timestamp: number } | null = null;
	let selectedEvent: DesaturationEvent | null = null;

	let currentSessionId: string | null = null;
	let sessionStartTime: number = 0;

	let odi = 0;
	let ahi = 0;
	let avgSpO2 = 98;
	let minSpO2 = 98;

	const simulator = new DataSimulator();
	let ppgInterval: number | null = null;
	let spo2Interval: number | null = null;
	let analysisWorker: Worker | null = null;

	async function initApp(): Promise<void> {
		isLoading = true;
		try {
			await initDatabase();
			historicalSessions = await getAllSessions();
		} catch (error) {
			console.error('Failed to initialize database:', error);
		} finally {
			isLoading = false;
		}
	}

	function generateHistoricalData(): void {
		isLoading = true;
		
		const { ppgData: histPpg, spo2Data: histSpO2, apneaEvents: histApnea, desaturationEvents: histDesat } = 
			simulator.generateSleepSessionData(8);

		ppgData = histPpg.slice(-500);
		spo2Data = histSpO2;
		apneaEvents = histApnea;
		desaturationEvents = histDesat;

		calculateMetrics(histSpO2, histApnea, histDesat);

		isLoading = false;
	}

	async function startMonitoring(): Promise<void> {
		isMonitoring = true;
		sessionStartTime = Date.now();
		ppgData = [];
		spo2Data = [];
		desaturationEvents = [];
		apneaEvents = [];

		const session: SleepSession = {
			id: `session-${Date.now()}`,
			startTime: sessionStartTime,
			endTime: sessionStartTime,
			avgSpO2: 98,
			minSpO2: 98,
			odi: 0,
			ahi: 0,
			events: [],
			desaturations: []
		};
		currentSessionId = session.id;
		await createSession(session);

		try {
			const WorkerModule = await import('$lib/workers/respirationAnalyzer.worker?worker');
			analysisWorker = new WorkerModule.default();
			
			analysisWorker.onmessage = function(event: MessageEvent) {
				const { type, payload } = event.data;
				
				switch (type) {
					case 'apnea_detected':
						if (payload && Array.isArray(payload)) {
							apneaEvents = [...apneaEvents, ...(payload as ApneaEvent[])];
						}
						break;
					case 'spo2_analyzed':
						if (payload && typeof payload === 'object') {
							const data = payload as { desaturations: DesaturationEvent[]; odi: number };
							if (data.desaturations.length > 0) {
								desaturationEvents = [...desaturationEvents, ...data.desaturations];
							}
							odi = data.odi;
						}
						break;
					case 'error':
						console.error('Worker error:', payload);
						break;
				}
			};

			analysisWorker.postMessage({ type: 'detect_apnea' });
		} catch (error) {
			console.warn('Web Worker not available, running in main thread');
		}

		ppgInterval = window.setInterval(() => {
			const newPpgData = simulator.generatePPGData(1000);
			ppgData = [...ppgData, ...newPpgData].slice(-1000);

			if (analysisWorker) {
				analysisWorker.postMessage({
					type: 'process_ppg',
					payload: newPpgData
				});
			}
		}, 1000);

		spo2Interval = window.setInterval(() => {
			const newSpO2Data = simulator.generateSpO2Data(1000);
			spo2Data = [...spo2Data, ...newSpO2Data];

			if (analysisWorker) {
				analysisWorker.postMessage({
					type: 'analyze_spo2',
					payload: newSpO2Data
				});
			}

			if (spo2Data.length > 10) {
				const recentData = spo2Data.slice(-600);
				avgSpO2 = recentData.reduce((sum, d) => sum + d.spo2, 0) / recentData.length;
				minSpO2 = Math.min(...recentData.map(d => d.spo2));
			}
		}, 1000);
	}

	async function stopMonitoring(): Promise<void> {
		isMonitoring = false;

		if (ppgInterval !== null) {
			window.clearInterval(ppgInterval);
			ppgInterval = null;
		}

		if (spo2Interval !== null) {
			window.clearInterval(spo2Interval);
			spo2Interval = null;
		}

		if (analysisWorker) {
			analysisWorker.postMessage({ type: 'stop' });
			analysisWorker.terminate();
			analysisWorker = null;
		}

		if (currentSessionId && spo2Data.length > 0) {
			await addBulkPPGData(ppgData);
			await addBulkSpO2Data(spo2Data);
			
			historicalSessions = await getAllSessions();
		}
	}

	function calculateMetrics(
		spo2Data: SpO2Data[],
		apneaEvents: ApneaEvent[],
		desaturationEvents: DesaturationEvent[]
	): void {
		if (spo2Data.length === 0) return;

		avgSpO2 = spo2Data.reduce((sum, d) => sum + d.spo2, 0) / spo2Data.length;
		minSpO2 = Math.min(...spo2Data.map(d => d.spo2));

		const startTime = spo2Data[0].timestamp;
		const endTime = spo2Data[spo2Data.length - 1].timestamp;
		const durationHours = (endTime - startTime) / (1000 * 60 * 60);

		ahi = durationHours > 0 ? apneaEvents.length / durationHours : 0;
		odi = durationHours > 0 ? desaturationEvents.length / durationHours : 0;
	}

	function formatTime(timestamp: number): string {
		const date = new Date(timestamp);
		return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
	}

	function handleSpO2Hover(event: CustomEvent<{ spo2: number; pulseRate: number; timestamp: number } | null>): void {
		hoverInfo = event.detail || null;
	}

	function handleSpO2Select(event: CustomEvent<DesaturationEvent | null>): void {
		selectedEvent = event.detail || null;
	}

	onMount(() => {
		initApp();
		generateHistoricalData();
	});

	onDestroy(() => {
		if (isMonitoring) {
			stopMonitoring();
		}
		closeDatabase();
	});
</script>

<div class="app-container">
	<header class="app-header">
		<div class="header-content">
			<h1 class="app-title">
				<span class="title-icon">🫁</span>
				OxyMonitors
			</h1>
			<p class="app-subtitle">睡眠呼吸暂停风险监测系统</p>
		</div>
		<div class="header-actions">
			{#if isMonitoring}
				<span class="recording-indicator">
					<span class="pulse-dot"></span>
					监测中
				</span>
			{/if}
			<button
				class="toggle-button"
				class:active={showHistory}
				on:click={() => showHistory = !showHistory}
			>
				{showHistory ? '返回监测' : '历史记录'}
			</button>
		</div>
	</header>

	{#if isLoading}
		<div class="loading-container">
			<div class="spinner"></div>
			<p>加载中...</p>
		</div>
	{:else if showHistory}
		<div class="history-view">
			<h2>历史监测记录</h2>
			{#if historicalSessions.length === 0}
				<div class="empty-state">
					<p>暂无历史记录</p>
					<p class="hint">开始监测以生成记录</p>
				</div>
			{:else}
				<div class="sessions-list">
					{#each historicalSessions as session}
						<div class="session-card">
							<div class="session-header">
								<h3>睡眠监测 - {new Date(session.startTime).toLocaleDateString()}</h3>
								<span class="session-time">
									{formatTime(session.startTime)} - {formatTime(session.endTime)}
								</span>
							</div>
							<div class="session-metrics">
								<div class="session-metric">
									<span class="metric-label">平均血氧</span>
									<span class="metric-value">{session.avgSpO2.toFixed(1)}%</span>
								</div>
								<div class="session-metric">
									<span class="metric-label">ODI</span>
									<span class="metric-value">{session.odi.toFixed(1)}</span>
								</div>
								<div class="session-metric">
									<span class="metric-label">AHI</span>
									<span class="metric-value">{session.ahi.toFixed(1)}</span>
								</div>
								<div class="session-metric">
									<span class="metric-label">事件数</span>
									<span class="metric-value">{session.events.length}</span>
								</div>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		<main class="main-content">
			<section class="control-section">
				<div class="control-buttons">
					{#if !isMonitoring}
						<button
							class="primary-button start-button"
							on:click={startMonitoring}
							disabled={isMonitoring}
						>
							<span class="button-icon">▶</span>
							开始监测
						</button>
					{:else}
						<button
							class="primary-button stop-button"
							on:click={stopMonitoring}
							disabled={!isMonitoring}
						>
							<span class="button-icon">⏹</span>
							停止监测
						</button>
					{/if}
					<button
						class="secondary-button"
						on:click={generateHistoricalData}
						disabled={isMonitoring}
					>
						生成模拟数据
					</button>
				</div>

				{#if hoverInfo}
					<div class="hover-info-panel">
						<div class="info-item">
							<span class="info-label">时间</span>
							<span class="info-value">{formatTime(hoverInfo.timestamp)}</span>
						</div>
						<div class="info-item">
							<span class="info-label">血氧</span>
							<span class="info-value">{hoverInfo.spo2.toFixed(1)}%</span>
						</div>
						<div class="info-item">
							<span class="info-label">脉率</span>
							<span class="info-value">{hoverInfo.pulseRate.toFixed(0)} bpm</span>
						</div>
					</div>
				{/if}
			</section>

			<section class="charts-section">
				<div class="chart-card">
					<div class="chart-header">
						<h3>光电容积脉搏波 (PPG)</h3>
						<span class="data-points">{ppgData.length} 数据点</span>
					</div>
					<PPGChart data={ppgData} width={800} height={280} />
				</div>

				<div class="chart-card">
					<div class="chart-header">
						<h3>血氧饱和度趋势 (SpO2)</h3>
						<div class="header-right">
							{#if selectedEvent}
								<span class="event-info">
									选中事件: {selectedEvent.severity} - 最低 {selectedEvent.minSpO2}%
								</span>
							{/if}
						</div>
					</div>
					<SpO2Chart
						data={spo2Data}
						desaturations={desaturationEvents}
						width={800}
						height={250}
						on:hover={handleSpO2Hover}
						on:select={handleSpO2Select}
					/>
				</div>
			</section>

			<section class="metrics-section">
				<ODIDisplay
					odi={odi}
					ahi={ahi}
					eventCount={apneaEvents.length + desaturationEvents.length}
					avgSpO2={avgSpO2}
					minSpO2={minSpO2}
					sessionDuration={isMonitoring ? Date.now() - sessionStartTime : 0}
				/>
			</section>

			{#if apneaEvents.length > 0 || desaturationEvents.length > 0}
				<section class="events-section">
					<h3>检测到的事件</h3>
					
					{#if apneaEvents.length > 0}
						<div class="event-category">
							<h4>呼吸暂停事件 ({apneaEvents.length})</h4>
							<div class="events-grid">
								{#each apneaEvents.slice(-10) as event}
									<div class="event-card apnea-card">
										<div class="event-type">
											{event.type === 'obstructive' ? '阻塞性' : 
											 event.type === 'central' ? '中枢性' : '混合性'}
										</div>
										<div class="event-time">{formatTime(event.timestamp)}</div>
										<div class="event-details">
											<span>持续: {(event.duration / 1000).toFixed(0)}s</span>
											<span>血氧下降: {event.spo2Drop.toFixed(1)}%</span>
											<span>置信度: {(event.confidence * 100).toFixed(0)}%</span>
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/if}

					{#if desaturationEvents.length > 0}
						<div class="event-category">
							<h4>血氧降低事件 ({desaturationEvents.length})</h4>
							<div class="events-grid">
								{#each desaturationEvents.slice(-10) as event}
									<div 
										class="event-card desaturation-card"
										class:selected={selectedEvent?.id === event.id}
										on:click={() => selectedEvent = selectedEvent?.id === event.id ? null : event}
									>
										<div class="event-type severity-{event.severity}">
											{event.severity === 'mild' ? '轻度' : 
											 event.severity === 'moderate' ? '中度' : '重度'}
										</div>
										<div class="event-time">
											{formatTime(event.startTime)} - {formatTime(event.endTime)}
										</div>
										<div class="event-details">
											<span>最低: {event.minSpO2}%</span>
											<span>持续: {(event.duration / 1000).toFixed(0)}s</span>
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/if}
				</section>
			{/if}
		</main>
	{/if}

	<footer class="app-footer">
		<p>OxyMonitors - 基于 Svelte 5 + TypeScript 的睡眠呼吸暂停风险监测系统</p>
		<p class="disclaimer">本系统仅供参考，不构成医疗建议。如有不适请咨询专业医生。</p>
	</footer>
</div>

<style>
	.app-container {
		min-height: 100vh;
		background: linear-gradient(180deg, #0f0f1a 0%, #1a1a2e 100%);
		color: #fff;
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
	}

	.app-header {
		background: rgba(255, 255, 255, 0.03);
		border-bottom: 1px solid rgba(255, 255, 255, 0.1);
		padding: 16px 32px;
	}

	.header-content {
		display: flex;
		align-items: baseline;
		gap: 16px;
	}

	.app-title {
		font-size: 28px;
		font-weight: 700;
		margin: 0;
		background: linear-gradient(135deg, #00ff88, #00d4ff);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}

	.title-icon {
		margin-right: 8px;
	}

	.app-subtitle {
		font-size: 14px;
		color: #888;
		margin: 0;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-top: 12px;
	}

	.recording-indicator {
		display: flex;
		align-items: center;
		gap: 8px;
		color: #ff4444;
		font-weight: 600;
	}

	.pulse-dot {
		width: 10px;
		height: 10px;
		background: #ff4444;
		border-radius: 50%;
		animation: pulse 1s infinite;
	}

	@keyframes pulse {
		0%, 100% { opacity: 1; transform: scale(1); }
		50% { opacity: 0.5; transform: scale(1.2); }
	}

	.toggle-button {
		padding: 8px 20px;
		background: rgba(255, 255, 255, 0.1);
		border: 1px solid rgba(255, 255, 255, 0.2);
		border-radius: 6px;
		color: #fff;
		font-size: 14px;
		cursor: pointer;
		transition: all 0.2s;
	}

	.toggle-button:hover {
		background: rgba(255, 255, 255, 0.15);
	}

	.toggle-button.active {
		background: linear-gradient(135deg, #00ff88, #00d4ff);
		border-color: transparent;
		color: #0a0a1a;
	}

	.loading-container {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 60px;
	}

	.spinner {
		width: 40px;
		height: 40px;
		border: 3px solid rgba(255, 255, 255, 0.1);
		border-top-color: #00ff88;
		border-radius: 50%;
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}

	.main-content {
		max-width: 1200px;
		margin: 0 auto;
		padding: 24px;
	}

	.control-section {
		margin-bottom: 24px;
	}

	.control-buttons {
		display: flex;
		gap: 12px;
		margin-bottom: 16px;
	}

	.primary-button {
		padding: 12px 32px;
		border: none;
		border-radius: 8px;
		font-size: 16px;
		font-weight: 600;
		cursor: pointer;
		transition: all 0.2s;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.start-button {
		background: linear-gradient(135deg, #00ff88, #00d4ff);
		color: #0a0a1a;
	}

	.start-button:hover:not(:disabled) {
		transform: translateY(-2px);
		box-shadow: 0 4px 20px rgba(0, 255, 136, 0.4);
	}

	.stop-button {
		background: linear-gradient(135deg, #ff4444, #ff6666);
		color: #fff;
	}

	.stop-button:hover:not(:disabled) {
		transform: translateY(-2px);
		box-shadow: 0 4px 20px rgba(255, 68, 68, 0.4);
	}

	.primary-button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.secondary-button {
		padding: 12px 24px;
		background: rgba(255, 255, 255, 0.1);
		border: 1px solid rgba(255, 255, 255, 0.2);
		border-radius: 8px;
		color: #fff;
		font-size: 14px;
		cursor: pointer;
		transition: all 0.2s;
	}

	.secondary-button:hover:not(:disabled) {
		background: rgba(255, 255, 255, 0.15);
	}

	.secondary-button:disabled {
		opacity: 0.3;
		cursor: not-allowed;
	}

	.hover-info-panel {
		display: flex;
		gap: 24px;
		padding: 12px 20px;
		background: rgba(255, 255, 255, 0.05);
		border-radius: 8px;
	}

	.info-item {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.info-label {
		font-size: 12px;
		color: #888;
	}

	.info-value {
		font-size: 16px;
		font-weight: 600;
	}

	.charts-section {
		display: flex;
		flex-direction: column;
		gap: 24px;
		margin-bottom: 24px;
	}

	.chart-card {
		background: rgba(255, 255, 255, 0.03);
		border-radius: 12px;
		padding: 20px;
		border: 1px solid rgba(255, 255, 255, 0.08);
	}

	.chart-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 16px;
	}

	.chart-header h3 {
		margin: 0;
		font-size: 16px;
		color: #ddd;
	}

	.header-right {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.data-points {
		font-size: 12px;
		color: #666;
	}

	.event-info {
		font-size: 12px;
		color: #ffaa00;
		background: rgba(255, 170, 0, 0.1);
		padding: 4px 12px;
		border-radius: 4px;
	}

	.metrics-section {
		margin-bottom: 24px;
	}

	.events-section {
		background: rgba(255, 255, 255, 0.03);
		border-radius: 12px;
		padding: 20px;
		border: 1px solid rgba(255, 255, 255, 0.08);
	}

	.events-section h3 {
		margin: 0 0 16px 0;
		font-size: 18px;
	}

	.event-category {
		margin-bottom: 20px;
	}

	.event-category:last-child {
		margin-bottom: 0;
	}

	.event-category h4 {
		margin: 0 0 12px 0;
		font-size: 14px;
		color: #aaa;
	}

	.events-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 12px;
	}

	.event-card {
		background: rgba(255, 255, 255, 0.05);
		border-radius: 8px;
		padding: 12px;
		border: 1px solid rgba(255, 255, 255, 0.08);
		transition: all 0.2s;
	}

	.event-card:hover {
		background: rgba(255, 255, 255, 0.08);
		transform: translateY(-2px);
	}

	.event-card.selected {
		border-color: #ffaa00;
		background: rgba(255, 170, 0, 0.1);
	}

	.apnea-card .event-type {
		color: #ff6600;
	}

	.desaturation-card .event-type {
		color: #ffaa00;
	}

	.event-type.severity-severe {
		color: #ff0044;
	}

	.event-type.severity-moderate {
		color: #ff6600;
	}

	.event-type.severity-mild {
		color: #ffaa00;
	}

	.event-type {
		font-size: 12px;
		font-weight: 600;
		margin-bottom: 4px;
	}

	.event-time {
		font-size: 11px;
		color: #888;
		margin-bottom: 8px;
	}

	.event-details {
		display: flex;
		gap: 12px;
		font-size: 11px;
		color: #aaa;
	}

	.history-view {
		max-width: 1200px;
		margin: 0 auto;
		padding: 24px;
	}

	.history-view h2 {
		margin: 0 0 24px 0;
		font-size: 24px;
	}

	.empty-state {
		text-align: center;
		padding: 60px;
		color: #888;
	}

	.empty-state .hint {
		font-size: 14px;
		color: #666;
	}

	.sessions-list {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.session-card {
		background: rgba(255, 255, 255, 0.03);
		border-radius: 12px;
		padding: 20px;
		border: 1px solid rgba(255, 255, 255, 0.08);
		transition: all 0.2s;
	}

	.session-card:hover {
		background: rgba(255, 255, 255, 0.05);
	}

	.session-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 16px;
	}

	.session-header h3 {
		margin: 0;
		font-size: 16px;
	}

	.session-time {
		font-size: 13px;
		color: #888;
	}

	.session-metrics {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 16px;
	}

	.session-metric {
		text-align: center;
	}

	.session-metric .metric-label {
		display: block;
		font-size: 12px;
		color: #888;
		margin-bottom: 4px;
	}

	.session-metric .metric-value {
		font-size: 20px;
		font-weight: 600;
		color: #00ff88;
	}

	.app-footer {
		text-align: center;
		padding: 24px;
		color: #666;
		font-size: 12px;
		border-top: 1px solid rgba(255, 255, 255, 0.05);
		margin-top: 48px;
	}

	.app-footer p {
		margin: 4px 0;
	}

	.disclaimer {
		color: #555;
		font-size: 11px;
	}

	@media (max-width: 768px) {
		.app-header {
			padding: 16px;
		}

		.header-content {
			flex-direction: column;
			gap: 8px;
		}

		.control-buttons {
			flex-direction: column;
		}

		.primary-button,
		.secondary-button {
			width: 100%;
			justify-content: center;
		}

		.hover-info-panel {
			flex-direction: column;
			gap: 12px;
		}

		.session-metrics {
			grid-template-columns: repeat(2, 1fr);
		}

		.events-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
