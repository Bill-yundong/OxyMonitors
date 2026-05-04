<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { PPGData } from '$lib/types';

	export let data: PPGData[] = [];
	export let width = 800;
	export let height = 300;
	export let backgroundColor = '#1a1a2e';
	export let lineColor = '#00ff88';
	export let gridColor = '#2a2a4e';
	export let showGrid = true;
	export let samplingRate = 100;

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D;
	let animationFrameId: number;
	let displayData: PPGData[] = [];

	const maxDataPoints = 500;
	const padding = 40;

	$: if (data.length > 0) {
		updateDisplayData();
	}

	function updateDisplayData() {
		displayData = data.slice(-maxDataPoints);
		if (displayData.length > 0 && ctx) {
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

	function drawGrid() {
		if (!showGrid || !ctx) return;

		ctx.strokeStyle = gridColor;
		ctx.lineWidth = 0.5;

		const gridWidth = (width - 2 * padding) / 10;
		const gridHeight = (height - 2 * padding) / 5;

		for (let i = 0; i <= 10; i++) {
			ctx.beginPath();
			ctx.moveTo(padding + i * gridWidth, padding);
			ctx.lineTo(padding + i * gridWidth, height - padding);
			ctx.stroke();
		}

		for (let i = 0; i <= 5; i++) {
			ctx.beginPath();
			ctx.moveTo(padding, padding + i * gridHeight);
			ctx.lineTo(width - padding, padding + i * gridHeight);
			ctx.stroke();
		}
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

		ctx.fillStyle = '#888';
		ctx.font = '12px sans-serif';
		ctx.textAlign = 'center';

		ctx.fillText('Time (s)', width / 2, height - 10);

		ctx.save();
		ctx.translate(15, height / 2);
		ctx.rotate(-Math.PI / 2);
		ctx.fillText('PPG Signal', 0, 0);
		ctx.restore();

		const now = Date.now();
		const timeSpan = displayData.length > 0 
			? displayData[displayData.length - 1].timestamp - displayData[0].timestamp 
			: 5000;
		
		for (let i = 0; i <= 5; i++) {
			const x = padding + (i / 5) * (width - 2 * padding);
			const timeValue = (i / 5) * (timeSpan / 1000);
			ctx.fillText(timeValue.toFixed(1) + 's', x, height - padding + 20);
		}
	}

	function render() {
		if (!ctx || displayData.length < 2) return;

		ctx.fillStyle = backgroundColor;
		ctx.fillRect(0, 0, width, height);

		drawGrid();
		drawAxes();

		const values = displayData.map(d => d.value);
		const minVal = Math.min(...values) * 0.95;
		const maxVal = Math.max(...values) * 1.05;
		const range = maxVal - minVal || 1;

		const chartWidth = width - 2 * padding;
		const chartHeight = height - 2 * padding;

		ctx.strokeStyle = lineColor;
		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';

		ctx.beginPath();

		displayData.forEach((point, index) => {
			const x = padding + (index / (displayData.length - 1)) * chartWidth;
			const y = height - padding - ((point.value - minVal) / range) * chartHeight;

			if (index === 0) {
				ctx.moveTo(x, y);
			} else {
				ctx.lineTo(x, y);
			}
		});

		ctx.stroke();

		const gradient = ctx.createLinearGradient(0, padding, 0, height - padding);
		gradient.addColorStop(0, lineColor + '33');
		gradient.addColorStop(1, lineColor + '00');

		ctx.fillStyle = gradient;
		ctx.beginPath();

		displayData.forEach((point, index) => {
			const x = padding + (index / (displayData.length - 1)) * chartWidth;
			const y = height - padding - ((point.value - minVal) / range) * chartHeight;

			if (index === 0) {
				ctx.moveTo(x, y);
			} else {
				ctx.lineTo(x, y);
			}
		});

		ctx.lineTo(padding + chartWidth, height - padding);
		ctx.lineTo(padding, height - padding);
		ctx.closePath();
		ctx.fill();

		if (displayData.length > 0) {
			const lastPoint = displayData[displayData.length - 1];
			const lastX = width - padding;
			const lastY = height - padding - ((lastPoint.value - minVal) / range) * chartHeight;

			ctx.beginPath();
			ctx.arc(lastX, lastY, 5, 0, Math.PI * 2);
			ctx.fillStyle = lineColor;
			ctx.fill();

			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 2;
			ctx.stroke();
		}
	}

	function startAnimation() {
		function animate() {
			if (displayData.length > 0) {
				render();
			}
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
		if (displayData.length > 0) {
			render();
		}
	}
</script>

<div class="ppg-chart-container">
	<canvas bind:this={canvas} class="ppg-canvas" />
</div>

<style>
	.ppg-chart-container {
		position: relative;
		border-radius: 8px;
		overflow: hidden;
		box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
	}

	.ppg-canvas {
		display: block;
		width: 100%;
		height: auto;
	}
</style>
