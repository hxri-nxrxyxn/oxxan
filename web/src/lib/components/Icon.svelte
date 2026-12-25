<script lang="ts">
	interface Props {
		src: string;
		size?: string;
		ratio?: number;
		label?: string;
	}

	let { src, size = 'var(--height-icon)', ratio = 1, label }: Props = $props();
</script>

<span
	class="icon"
	style:--icon-src={`url('${src}')`}
	style:--icon-size={size}
	style:--icon-ratio={ratio}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : true}
></span>

<style>
	.icon {
		display: inline-block;
		flex-shrink: 0;
		height: var(--icon-size);
		width: calc(var(--icon-size) * var(--icon-ratio));
		background-color: currentColor;
		-webkit-mask: var(--icon-src) center / contain no-repeat;
		mask: var(--icon-src) center / contain no-repeat;
	}
</style>
