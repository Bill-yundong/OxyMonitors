<script lang="ts">
	import { onMount, onDestroy, createEventDispatcher } from 'svelte';
	import type { SpO2Data, DesaturationEvent } from '$lib/types';

	export let data: SpO2Data[] = [];
	export let desaturations: DesaturationEvent[] = [];
	export let width = 800;
	export let height = 250;
	export let backgroundColor = '#1a1a2e';
	export let lineColor = '#00d4ff';
	export let gridColor = '#2a2a4e';
	export let showGrid = true;
	export let interactive = true;

	interface HoverInfo {
		x: number;
		y: number;
		spo2: number;
		pulseRate: number;
		timestamp: number;
	}

	const dispatch = createEventDispatcher<{
		hover: HoverInfo | null;
		select: DesaturationEvent | null;
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D;
	let animationFrameId: number;
	let hoverInfo: HoverInfo | null = null;
	let selectedEvent: DesaturationEvent | null = null;

	const padding = 50;
	const normalSpO2 = 95;
	const warningSpO2 = 90;
	const criticalSpO2 = 85;

	$: if (data.length > 0 || desaturations.length > 0) {
		if (ctx) {
			render();
		}
	}

	function initCanvas() {
		if (!canvas) return;
		ctx = canvas.getContext('2d')!;
		canvas.width = width;
		canvas.height = height;
		render();
	}

	function getColorForSpO2(spo2: number): string {
		if (spo2 >= normalSpO2) return '#00ff88';
		if (spo2 >= warningSpO2) return '#ffaa00';
		if (spo2 >= criticalSpO2) return '#ff6600';
		return '#ff0044';
	}

	function getSeverityColor(severity: DesaturationEvent['severity']): string {
		switch (severity) {
			case 'mild': return '#ffaa00';
			case 'moderate': return '#ff6600';
			case 'severe': return '#ff0044';
			default: return '#ffaa00';
		}
	}

	function drawBackgroundZones() {
		if (!ctx) return;

		const chartHeight = height - 2 * padding;
		const chartWidth = width - 2 * padding;

		const normalY = padding + chartHeight * ((100 - normalSpO2) / 15);
		const warningY = padding + chartHeight * ((100 - warningSpO2) / 15);
		const criticalY = padding + chartHeight * ((100 - criticalSpO2) / 15);

		const normalGradient = ctx.createLinearGradient(0, padding, 0, normalY);
		normalGradient.addColorStop(0, 'rgba(0, 255, 136, 0.1)');
		normalGradient.addColorStop(1, 'rgba(0, 255, 136, 0.05)');
		ctx.fillStyle = normalGradient;
		ctx.fillRect(padding, padding, chartWidth, normalY - padding);

		const warningGradient = ctx.createLinearGradient(0, normalY, 0, warningY);
		warningGradient.addColorStop(0, 'rgba(255, 170, 0, 0.1)');
		warningGradient.addColorStop(1, 'rgba(255, 170, 0, 0.05)');
		ctx.fillStyle = warningGradient;
		ctx.fillRect(padding, normalY, chartWidth, warningY - normalY);

		const criticalGradient = ctx.createLinearGradient(0, warningY, 0, height - padding);
		criticalGradient.addColorStop(0, 'rgba(255, 0, 68, 0.15)');
		criticalGradient.addColorStop(1, 'rgba(255, 0, 68, 0.1)');
		ctx.fillStyle = criticalGradient;
		ctx.fillRect(padding, warningY, chartWidth, height - padding - warningY);
	}

	function drawGrid() {
		if (!showGrid || !ctx) return;

		ctx.strokeStyle = gridColor;
		ctx.lineWidth = 0.5;

		const chartWidth = width - 2 * padding;
		const chartHeight = height - 2 * padding;

		const gridX = chartWidth / 10;
		for (let i = 0; i <= 10; i++) {
			ctx.beginPath();
			ctx.moveTo(padding + i * gridX, padding);
			ctx.lineTo(padding + i * gridX, height - padding);
			ctx.stroke();
		}

		for (let spo2 = 85; spo2 <= 100; spo2 += 3) {
			const y = padding + chartHeight * ((100 - spo2) / 15);
			ctx.beginPath();
			ctx.moveTo(padding, y);
			ctx.lineTo(width - padding, y);
			ctx.stroke();
		}

		ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)';
		ctx.lineWidth = 1;
		ctx.setLineDash([5, 5]);
		const warningLineY = padding + chartHeight * ((100 - warningSpO2) / 15);
		ctx.beginPath();
		ctx.moveTo(padding, warningLineY);
		ctx.lineTo(width - padding, warningLineY);
		ctx.stroke();
		ctx.setLineDash([]);
	}

	function drawAxes() {
		if (!ctx) return;

		ctx.strokeStyle = '#666';
		ctx.lineWidth = 1;

		ctx.beginPath();
		ctx.moveTo(padding, padding);
		ctx.lineTo(padding, height - padding);
		ctx.lineTo(width - padding, height - padding);
		ctx.stroke();

		ctx.fillStyle = '#aaa';
		ctx.font = '11px sans-serif';
		ctx.textAlign = 'right';

		const chartHeight = height - 2 * padding;
		for (let spo2 = 85; spo2 <= 100; spo2 += 5) {
			const y = padding + chartHeight * ((100 - spo2) / 15);
			ctx.fillText(`${spo2}%`, padding - 10, y + 4);
		}

		ctx.textAlign = 'center';
		ctx.fillText('SpO2 (%)', 20, height / 2);

		if (data.length > 0) {
			const startTime = data[0].timestamp;
			const endTime = data[data.length - 1].timestamp;
			const duration = endTime - startTime;

			for (let i = 0; i <= 5; i++) {
				const x = padding + (i / 5) * (width - 2 * padding);
				const timeMs = startTime + (i / 5) * duration;
				const date = new Date(timeMs);
				const timeStr = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
				ctx.fillText(timeStr, x, height - 10);
			}
		}
	}

	function drawSpO2Line() {
		if (!ctx || data.length < 2) return;

		const chartWidth = width - 2 * padding;
		const chartHeight = height - 2 * padding;

		const startTime = data[0].timestamp;
		const endTime = data[data.length - 1].timestamp;
		const timeRange = endTime - startTime || 1;

		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';

		ctx.beginPath();
		let isFirstPoint = true;

		for (let i = 0; i < data.length; i++) {
			const point = data[i];
			const x = padding + ((point.timestamp - startTime) / timeRange) * chartWidth;
			const y = padding + chartHeight * ((100 - Math.max(85, Math.min(100, point.spo2))) / 15);

			if (isFirstPoint) {
				ctx.moveTo(x, y);
				isFirstPoint = false;
			} else {
				const prevPoint = data[i - 1];
				const currentColor = getColorForSpO2(point.spo2);
				const prevColor = getColorForSpO2(prevPoint.spo2);

				if (currentColor !== prevColor) {
					ctx.strokeStyle = prevColor;
					ctx.stroke();
					ctx.beginPath();
					ctx.moveTo(x, y);
					ctx.strokeStyle = currentColor;
				} else {
					ctx.lineTo(x, y);
				}
			}
		}

		if (!isFirstPoint) {
			const lastPoint = data[data.length - 1];
			ctx.strokeStyle = getColorForSpO2(lastPoint.spo2);
			ctx.stroke();
		}

		if (data.length > 0) {
			const lastPoint = data[data.length - 1];
			const x = width - padding;
			const y = padding + chartHeight * ((100 - Math.max(85, Math.min(100, lastPoint.spo2))) / 15);

			ctx.beginPath();
			ctx.arc(x, y, 6, 0, Math.PI * 2);
			ctx.fillStyle = getColorForSpO2(lastPoint.spo2);
			ctx.fill();
			ctx.strokeStyle = '#fff';
			ctx.lineWidth = 2;
			ctx.stroke();
		}
	}

	function drawDesaturationMarkers() {
		if (!ctx || desaturations.length === 0 || data.length === 0) return;

		const chartWidth = width - 2 * padding;
		const chartHeight = height - 2 * padding;

		const startTime = data[0].timestamp;
		const endTime = data[data.length - 1].timestamp;
		const timeRange = endTime - startTime || 1;

		desaturations.forEach((event) => {
			const startX = padding + Math.max(0, Math.min(chartWidth, ((event.startTime - startTime) / timeRange) * chartWidth));
			const endX = padding + Math.max(0, Math.min(chartWidth, ((event.endTime - startTime) / timeRange) * chartWidth));

			const color = getSeverityColor(event.severity);
			const opacity = event === selectedEvent ? 0.4 : 0.2;

			ctx.fillStyle = color + Math.floor(opacity * 255).toString(16).padStart(2, '0');
			ctx.fillRect(startX, padding, endX - startX, chartHeight);

			if (event === selectedEvent) {
				ctx.strokeStyle = color;
				ctx.lineWidth = 2;
				ctx.strokeRect(startX, padding, endX - startX, chartHeight);
			}
		});
	}

	function drawHoverIndicator() {
		if (!ctx || !hoverInfo || data.length === 0) return;

		const chartWidth = width - 2 * padding;
		const chartHeight = height - 2 * padding;

		const startTime = data[0].timestamp;
		const endTime = data[data.length - 1].timestamp;
		const timeRange = endTime - startTime || 1;

		const x = padding + ((hoverInfo.timestamp - startTime) / timeRange) * chartWidth;

		ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
		ctx.lineWidth = 1;
		ctx.setLineDash([5, 5]);
		ctx.beginPath();
		ctx.moveTo(x, padding);
		ctx.lineTo(x, height - padding);
		ctx.stroke();
		ctx.setLineDash([]);

		const y = padding + chartHeight * ((100 - Math.max(85, Math.min(100, hoverInfo.spo2))) / 15);

		ctx.beginPath();
		ctx.arc(x, y, 8, 0, Math.PI * 2);
		ctx.fillStyle = getColorForSpO2(hoverInfo.spo2);
		ctx.fill();
		ctx.strokeStyle = '#fff';
		ctx.lineWidth = 2;
		ctx.stroke();
	}

	function render() {
		if (!ctx) return;

		ctx.fillStyle = backgroundColor;
		ctx.fillRect(0, 0, width, height);

		drawBackgroundZones();
		drawDesaturationMarkers();
		drawGrid();
		drawAxes();
		drawSpO2Line();
		drawHoverIndicator();
	}

	function handleMouseMove(event: MouseEvent) {
		if (!interactive || !canvas || data.length === 0) return;

		const rect = canvas.getBoundingClientRect();
		const scaleX = width / rect.width;
		const scaleY = height / rect.height;
		const mouseX = (event.clientX - rect.left) * scaleX;
		const mouseY = (event.clientY - rect.top) * scaleY;

		if (mouseX < padding || mouseX > width - padding) {
			hoverInfo = null;
			dispatch('hover', null);
			render();
			return;
		}

		const chartWidth = width - 2 * padding;
		const startTime = data[0].timestamp;
		const endTime = data[data.length - 1].timestamp;
		const timeRange = endTime - startTime || 1;

		const targetTime = startTime + ((mouseX - padding) / chartWidth) * timeRange;

		let closestIndex = 0;
		let closestDist = Infinity;

		for (let i = 0; i < data.length; i++) {
			const dist = Math.abs(data[i].timestamp - targetTime);
			if (dist < closestDist) {
				closestDist = dist;
				closestIndex = i;
			}
		}

		const closestPoint = data[closestIndex];
		hoverInfo = {
			x: mouseX,
			y: mouseY,
			spo2: closestPoint.spo2,
			pulseRate: closestPoint.pulseRate,
			timestamp: closestPoint.timestamp
		};

		dispatch('hover', hoverInfo);
		render();
	}

	function handleMouseLeave() {
		hoverInfo = null;
		dispatch('hover', null);
		render();
	}

	function handleClick(event: MouseEvent) {
		if (!interactive || !canvas || desaturations.length === 0 || data.length === 0) return;

		const rect = canvas.getBoundingClientRect();
		const scaleX = width / rect.width;
		const mouseX = (event.clientX - rect.left) * scaleX;

		const chartWidth = width - 2 * padding;
		const startTime = data[0].timestamp;
		const endTime = data[data.length - 1].timestamp;
		const timeRange = endTime - startTime || 1;

		const clickTime = startTime + ((mouseX - padding) / chartWidth) * timeRange;

		let clickedEvent: DesaturationEvent | null = null;
		for (const event of desaturations) {
			if (clickTime >= event.startTime && clickTime <= event.endTime) {
				clickedEvent = event;
				break;
			}
		}

		selectedEvent = clickedEvent;
		dispatch('select', selectedEvent);
		render();
	}

	function startAnimation() {
		function animate() {
			render();
			animationFrameId = requestAnimationFrame(animate);
		}
		animationFrameId = requestAnimationFrame(animate);
	}

	onMount(() => {
		initCanvas();
		startAnimation();
	});

	onDestroy(() => {
		if (animationFrameId) {
			cancelAnimationFrame(animationFrameId);
		}
	});

	$: if (canvas) {
		canvas.width = width;
		canvas.height = height;
		render();
	}
</script>

<div class="spo2-chart-container">
	<canvas
		bind:this={canvas}
		class="spo2-canvas"
		on:mousemove={handleMouseMove}
		on:mouseleave={handleMouseLeave}
		on:click={handleClick}
	/>
</div>

<style>
	.spo2-chart-container {
		position: relative;
		border-radius: 8px;
		overflow: hidden;
		box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
		cursor: crosshair;
	}

	.spo2-canvas {
		display: block;
		width: 100%;
		height: auto;
	}
</style>
