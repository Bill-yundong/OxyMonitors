<script lang="ts">
	export let odi: number = 0;
	export let ahi: number = 0;
	export let eventCount: number = 0;
	export let avgSpO2: number = 98;
	export let minSpO2: number = 95;
	export let sessionDuration: number = 0;

	$: riskLevel = calculateRiskLevel(odi, ahi);
	$: riskColor = getRiskColor(riskLevel);
	$: riskLabel = getRiskLabel(riskLevel);

	type RiskLevel = 'normal' | 'mild' | 'moderate' | 'severe';

	function calculateRiskLevel(odi: number, ahi: number): RiskLevel {
		const maxIndex = Math.max(odi, ahi);
		if (maxIndex < 5) return 'normal';
		if (maxIndex < 15) return 'mild';
		if (maxIndex < 30) return 'moderate';
		return 'severe';
	}

	function getRiskColor(level: RiskLevel): string {
		switch (level) {
			case 'normal': return '#00ff88';
			case 'mild': return '#ffaa00';
			case 'moderate': return '#ff6600';
			case 'severe': return '#ff0044';
			default: return '#00ff88';
		}
	}

	function getRiskLabel(level: RiskLevel): string {
		switch (level) {
			case 'normal': return '正常';
			case 'mild': return '轻度';
			case 'moderate': return '中度';
			case 'severe': return '重度';
			default: return '正常';
		}
	}

	function formatDuration(ms: number): string {
		if (ms === 0) return '--:--';
		const hours = Math.floor(ms / (1000 * 60 * 60));
		const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
		return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
	}
</script>

<div class="odi-display">
	<div class="risk-indicator">
		<div class="risk-circle" style="--risk-color: {riskColor}">
			<div class="risk-value">{odi.toFixed(1)}</div>
			<div class="risk-label">ODI</div>
		</div>
		<div class="risk-status">
			<span class="status-badge" style="--risk-color: {riskColor}">
				{riskLabel}风险
			</span>
		</div>
	</div>

	<div class="metrics-grid">
		<div class="metric-card">
			<div class="metric-label">睡眠时长</div>
			<div class="metric-value">{formatDuration(sessionDuration)}</div>
			<div class="metric-unit">小时:分钟</div>
		</div>

		<div class="metric-card">
			<div class="metric-label">平均血氧</div>
			<div class="metric-value" class:warning={avgSpO2 < 95}>{avgSpO2.toFixed(1)}</div>
			<div class="metric-unit">%</div>
		</div>

		<div class="metric-card">
			<div class="metric-label">最低血氧</div>
			<div class="metric-value" class:critical={minSpO2 < 90}>{minSpO2.toFixed(1)}</div>
			<div class="metric-unit">%</div>
		</div>

		<div class="metric-card">
			<div class="metric-label">呼吸暂停指数</div>
			<div class="metric-value">{ahi.toFixed(1)}</div>
			<div class="metric-unit">AHI</div>
		</div>

		<div class="metric-card">
			<div class="metric-label">事件总数</div>
			<div class="metric-value">{eventCount}</div>
			<div class="metric-unit">次</div>
		</div>

		<div class="metric-card">
			<div class="metric-label">氧减指数</div>
			<div class="metric-value">{odi.toFixed(1)}</div>
			<div class="metric-unit">ODI</div>
		</div>
	</div>

	<div class="risk-explanation">
		<h4>风险评估说明</h4>
		<ul>
			<li><span class="level-indicator normal"></span><strong>正常 (ODI < 5):</strong> 睡眠呼吸模式正常</li>
			<li><span class="level-indicator mild"></span><strong>轻度 (5 ≤ ODI < 15):</strong> 建议关注睡眠质量</li>
			<li><span class="level-indicator moderate"></span><strong>中度 (15 ≤ ODI < 30):</strong> 建议咨询医生</li>
			<li><span class="level-indicator severe"></span><strong>重度 (ODI ≥ 30):</strong> 请立即就医检查</li>
		</ul>
	</div>
</div>

<style>
	.odi-display {
		background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
		border-radius: 16px;
		padding: 24px;
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
	}

	.risk-indicator {
		display: flex;
		align-items: center;
		gap: 32px;
		margin-bottom: 24px;
		padding-bottom: 24px;
		border-bottom: 1px solid rgba(255, 255, 255, 0.1);
	}

	.risk-circle {
		position: relative;
		width: 120px;
		height: 120px;
		border-radius: 50%;
		background: conic-gradient(var(--risk-color) 0deg, var(--risk-color) calc(var(--risk-angle, 0) * 1deg), rgba(255, 255, 255, 0.1) calc(var(--risk-angle, 0) * 1deg));
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		box-shadow: 0 0 20px rgba(0, 0, 0, 0.3);
	}

	.risk-circle::before {
		content: '';
		position: absolute;
		width: 100px;
		height: 100px;
		border-radius: 50%;
		background: #1a1a2e;
		z-index: 1;
	}

	.risk-value {
		font-size: 32px;
		font-weight: bold;
		color: var(--risk-color);
		z-index: 2;
		line-height: 1;
	}

	.risk-label {
		font-size: 12px;
		color: #888;
		z-index: 2;
		margin-top: 4px;
	}

	.risk-status {
		flex: 1;
	}

	.status-badge {
		display: inline-block;
		padding: 8px 24px;
		background: var(--risk-color);
		color: #1a1a2e;
		font-weight: bold;
		font-size: 18px;
		border-radius: 8px;
		text-transform: uppercase;
		letter-spacing: 1px;
	}

	.metrics-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 16px;
		margin-bottom: 24px;
	}

	.metric-card {
		background: rgba(255, 255, 255, 0.05);
		border-radius: 12px;
		padding: 16px;
		text-align: center;
		transition: transform 0.2s, background 0.2s;
	}

	.metric-card:hover {
		background: rgba(255, 255, 255, 0.08);
		transform: translateY(-2px);
	}

	.metric-label {
		font-size: 12px;
		color: #888;
		margin-bottom: 8px;
	}

	.metric-value {
		font-size: 28px;
		font-weight: bold;
		color: #fff;
		line-height: 1;
	}

	.metric-value.warning {
		color: #ffaa00;
	}

	.metric-value.critical {
		color: #ff0044;
	}

	.metric-unit {
		font-size: 11px;
		color: #666;
		margin-top: 4px;
	}

	.risk-explanation {
		background: rgba(255, 255, 255, 0.03);
		border-radius: 12px;
		padding: 20px;
	}

	.risk-explanation h4 {
		margin: 0 0 12px 0;
		color: #fff;
		font-size: 14px;
	}

	.risk-explanation ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.risk-explanation li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 0;
		color: #aaa;
		font-size: 13px;
	}

	.risk-explanation strong {
		color: #ddd;
	}

	.level-indicator {
		display: inline-block;
		width: 12px;
		height: 12px;
		border-radius: 50%;
	}

	.level-indicator.normal {
		background: #00ff88;
	}

	.level-indicator.mild {
		background: #ffaa00;
	}

	.level-indicator.moderate {
		background: #ff6600;
	}

	.level-indicator.severe {
		background: #ff0044;
	}

	@media (max-width: 768px) {
		.metrics-grid {
			grid-template-columns: repeat(2, 1fr);
		}

		.risk-indicator {
			flex-direction: column;
			text-align: center;
		}
	}
</style>
