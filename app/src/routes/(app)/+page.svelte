<script lang="ts">
	import PageHeading from "$lib/components/page-heading.svelte";
	import MetricCard from "$lib/components/metric-card.svelte";
	import AlertCard from "$lib/components/alert-card.svelte";
	import BoxesIcon from "@lucide/svelte/icons/boxes";
	import AlertTriangleIcon from "@lucide/svelte/icons/alert-triangle";
	import PackageXIcon from "@lucide/svelte/icons/package-x";
	import { productsState, ordersState, categoriesState } from "$lib/stores/app.svelte";

	import * as Card from "$lib/components/ui/card";
	import * as Table from "$lib/components/ui/table";
	import * as Chart from "$lib/components/ui/chart/index.js";
	import { AreaChart } from "layerchart";
	import { scaleBand } from "d3-scale";
	import { cubicInOut } from "svelte/easing";

	const lowThreshold = 3;

	const outOfStock = $derived(productsState.filter((p) => p.stock === 0));
	const lowStock = $derived(productsState.filter((p) => p.stock > 0 && p.stock < lowThreshold));
	const totalUnits = $derived(productsState.reduce((a, p) => a + p.stock, 0));
	const newOrders = $derived(ordersState.filter((o) => o.status === "new"));
	const deadStock = $derived(productsState.filter((p) => p.deadStockDays != null));
	const deadStockTotal = $derived(deadStock.reduce((a, p) => a + p.stock * p.price, 0));

	const validOrders = $derived(ordersState.filter((o) => o.status !== "cancelled"));

	const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	
	const revenueData = $derived.by(() => {
		const now = new Date();
		const result = [];
		for (let i = 5; i >= 0; i--) {
			const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
			const monthName = months[d.getMonth()];
			const year = d.getFullYear();
			
			const monthOrders = validOrders.filter((o) => {
				if (!o.time) return false;
				const orderDate = new Date(o.time);
				return !isNaN(orderDate.getTime()) && orderDate.getMonth() === d.getMonth() && orderDate.getFullYear() === year;
			});
			
			const monthRev = monthOrders.reduce((a, o) => a + o.total, 0);
			result.push({ month: monthName, revenue: monthRev, orders: monthOrders.length });
		}
		return result;
	});

	const revenue = $derived(revenueData[revenueData.length - 1].revenue);
	const lastRevenue = $derived(revenueData[revenueData.length - 2]?.revenue || 0);
	const growth = $derived(lastRevenue > 0 ? Math.round(((revenue - lastRevenue) / lastRevenue) * 100) : (revenue > 0 ? 100 : 0));
	const growthLabel = $derived(`${growth >= 0 ? "+" : ""}${growth}%`);
	const growthTone = $derived(growth >= 0 ? "success" : "destructive");

	function formatMoney(n: number) {
		return "₹" + n.toLocaleString("en-IN");
	}

	const revenueConfig = {
		orders: { label: "Orders", color: "var(--chart-2)" },
		revenue: { label: "Revenue (₹)", color: "var(--chart-2)" }
	} satisfies Chart.ChartConfig;

	// category demand summary
	const catSummary = $derived(
		[...productsState]
			.reduce<Map<string, { sold: number; revenue: number }>>((m, p) => {
				const cur = m.get(p.category) ?? { sold: 0, revenue: 0 };
				cur.sold += p.sold;
				cur.revenue += p.price * p.sold;
				m.set(p.category, cur);
				return m;
			}, new Map())
	);

	const catTable = $derived(
		[...catSummary.entries()]
			.map(([name, v]) => ({
				name,
				label: categoriesState.find((c) => c.id === name)?.name ?? name,
				...v
			}))
			.sort((a, b) => b.revenue - a.revenue)
	);
</script>

<div class="flex flex-col gap-6">
	<PageHeading title="Dashboard" description="Store health and analytics at a glance" />

	<!-- KPI metrics -->
	<div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
		<MetricCard label="Revenue (this month)" value={formatMoney(revenue)} badge={growthLabel} badgeTone={growthTone} href="/" />
		<MetricCard label="Active products" value={String(productsState.length)} sub={`${totalUnits} units on hand`} href="/inventory" />
		<MetricCard label="New orders" value={String(newOrders.length)} badge={newOrders.length ? "needs action" : "all clear"} badgeTone={newOrders.length ? "destructive" : "secondary"} href="/orders?tab=new" />
	</div>

	<!-- Alerts row -->
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<AlertCard
			title="Stock Out"
			value={outOfStock.length}
			hint={outOfStock.map((p) => p.name).slice(0, 2).join(", ")}
			tone="danger"
			icon={AlertTriangleIcon}
			href="/inventory?filter=out-of-stock"
		/>
		<AlertCard
			title="Low Stock"
			value={lowStock.length}
			hint="≤ {lowThreshold} units left"
			tone="warn"
			icon={BoxesIcon}
			href="/inventory?filter=low-stock"
		/>
		<AlertCard
			title="Dead Stock"
			value={deadStock.length}
			hint={formatMoney(deadStockTotal) + " tied up"}
			tone="warn"
			icon={PackageXIcon}
			href="/inventory?filter=dead-stock"
		/>
	</div>

	<div class="grid gap-4">
		<Card.Root>
			<Card.Header>
				<Card.Title>Revenue & orders trend</Card.Title>
				<Card.Description>Last 7 months</Card.Description>
			</Card.Header>
			<Card.Content>
				<Chart.Container config={revenueConfig} class="min-h-[200px] w-full">
					<AreaChart
						data={revenueData}
						xScale={scaleBand().padding(0.3)}
						x="month"
						y="revenue"
						axis="x"
						series={[{ key: "revenue", label: revenueConfig.revenue.label, color: revenueConfig.revenue.color }]}
						props={{
							area: { motion: { type: "tween", duration: 500, easing: cubicInOut } },
							line: { strokeWidth: 2 }
						}}
					>
						{#snippet tooltip()}
							<Chart.Tooltip hideLabel />
						{/snippet}
					</AreaChart>
				</Chart.Container>
			</Card.Content>
			<Card.Footer>
				<div class="flex w-full items-start gap-2 text-sm">
					<div class="grid gap-1.5">
						<div class="flex items-center gap-2 leading-none font-medium">
							₹{revenueData[revenueData.length - 1].revenue.toLocaleString("en-IN")} last month
						</div>
						<div class="flex items-center gap-2 leading-none text-muted-foreground">
							Revenue and order volume over the last 7 months
						</div>
					</div>
				</div>
			</Card.Footer>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Revenue by Category</Card.Title>
				<Card.Description>Lifetime revenue contribution</Card.Description>
			</Card.Header>
			<Card.Content class="p-0">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Category</Table.Head>
							<Table.Head class="text-right">Sold</Table.Head>
							<Table.Head class="text-right">Revenue</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each catTable as row (row.name)}
							<Table.Row>
								<Table.Cell class="font-medium">{row.label}</Table.Cell>
								<Table.Cell class="text-right">{row.sold}</Table.Cell>
								<Table.Cell class="text-right">{formatMoney(row.revenue)}</Table.Cell>
							</Table.Row>
						{/each}
						{#if catTable.length === 0}
							<Table.Row>
								<Table.Cell colspan={3} class="py-8 text-center text-muted-foreground">No category revenue data yet.</Table.Cell>
							</Table.Row>
						{/if}
					</Table.Body>
				</Table.Root>
			</Card.Content>
		</Card.Root>
	</div>
</div>
