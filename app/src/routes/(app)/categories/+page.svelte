<script lang="ts">
	import PageHeading from "$lib/components/page-heading.svelte";
	import * as Card from "$lib/components/ui/card";
	import * as Table from "$lib/components/ui/table";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as AlertDialog from "$lib/components/ui/alert-dialog";
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import { Button } from "$lib/components/ui/button";
	import { toast } from "svelte-sonner";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import { API_BASE, apiFetch } from "$lib/config";
	import { categoriesState } from "$lib/stores/app.svelte";

	type Category = {
		id: string;
		name: string;
		imageId: string;
	};

	const categories = $derived(categoriesState);

	let isSaving = $state(false);

	let showAddModal = $state(false);
	let newCatName = $state("");
	let newCatId = $derived(generateSlug(newCatName));

	function generateSlug(name: string) {
		return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
	}

	async function parseJson(res: Response) {
		const text = await res.text();
		try {
			return JSON.parse(text);
		} catch {
			throw new Error(`Expected JSON response from backend (got HTTP ${res.status})`);
		}
	}

	let editingCategory = $state<Category | null>(null);
	let editingCategoryId = $derived(editingCategory ? generateSlug(editingCategory.name) : '');

	function resetAddModal() {
		newCatName = "";
		showAddModal = true;
	}

	async function handleAdd() {
		if (!newCatId || !newCatName.trim()) {
			toast.error("Please enter a category name.");
			return;
		}

		isSaving = true;
		try {
			const res = await apiFetch(`${API_BASE}/admin/categories`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					id: newCatId,
					name: newCatName.trim(),
					imageId: ""
				})
			});
			const data = await parseJson(res);
			if (res.ok) {
				toast.success("Category created!");
				showAddModal = false;
				newCatName = "";
				window.dispatchEvent(new Event("reload-store"));
			} else {
				throw new Error(data.error || "API Error");
			}
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e) || "Failed to create category.");
		} finally {
			isSaving = false;
		}
	}

	async function handleEdit() {
		if (!editingCategory || !editingCategory.name.trim()) {
			toast.error("Please enter a category name.");
			return;
		}

		isSaving = true;
		try {
			const res = await apiFetch(`${API_BASE}/admin/categories/${editingCategory.id}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: editingCategory.name.trim(),
					imageId: editingCategory.imageId || "",
					id: editingCategoryId
				})
			});
			const data = await parseJson(res);
			if (res.ok) {
				toast.success("Category updated!");
				editingCategory = null;
				window.dispatchEvent(new Event("reload-store"));
			} else {
				throw new Error(data.error || "API Error");
			}
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e) || "Failed to update category.");
		} finally {
			isSaving = false;
		}
	}

	let deleteTarget = $state<Category | null>(null);

	async function handleDelete(id: string) {
		try {
			const res = await apiFetch(`${API_BASE}/admin/categories/${id}`, {
				method: 'DELETE'
			});
			const data = await parseJson(res);
			if (res.ok) {
				toast.success("Category deleted.");
				window.dispatchEvent(new Event("reload-store"));
			} else {
				throw new Error(data.error || "Failed to delete category.");
			}
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e) || "Failed to delete category.");
		}
	}

	function startEdit(c: Category) {
		editingCategory = { ...c };
	}
</script>

<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<PageHeading title="Categories" description="Manage your storefront product categories" />
		<div class="flex items-center gap-2">
			<Button onclick={resetAddModal}>
				<PlusIcon data-icon="inline-start" /> Add Category
			</Button>
		</div>
	</div>

	<Card.Root>
		<Card.Content class="p-0">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>ID (Slug)</Table.Head>
						<Table.Head>Name</Table.Head>
						<Table.Head class="text-right">Actions</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each categories as c (c.id)}
						<Table.Row>
							<Table.Cell class="font-medium">{c.id}</Table.Cell>
							<Table.Cell>{c.name}</Table.Cell>
							<Table.Cell class="text-right">
								<Button variant="ghost" size="sm" onclick={() => startEdit(c)}>Edit</Button>
								<Button variant="ghost" size="sm" class="text-red-500 hover:text-red-700" onclick={() => (deleteTarget = c)}>Delete</Button>
							</Table.Cell>
						</Table.Row>
					{/each}
					{#if categories.length === 0}
						<Table.Row>
							<Table.Cell colspan={3} class="text-center text-muted-foreground py-8">No categories found.</Table.Cell>
						</Table.Row>
					{/if}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
</div>

<Dialog.Root bind:open={showAddModal}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Add New Category</Dialog.Title>
			<Dialog.Description>Create a new product grouping.</Dialog.Description>
		</Dialog.Header>
		<div class="grid gap-4 py-4">
			<div class="grid gap-2">
				<Label>Name</Label>
				<Input bind:value={newCatName} placeholder="e.g. Running" />
			</div>
			<div class="grid gap-2">
				<Label>ID (Slug)</Label>
				<Input value={newCatId} disabled class="bg-muted text-muted-foreground" />
				<p class="text-xs text-muted-foreground">Auto-generated identifier used for routing and linking.</p>
			</div>
		</div>
		<Dialog.Footer>
			<Button variant="secondary" onclick={() => (showAddModal = false)}>Cancel</Button>
			<Button onclick={handleAdd} disabled={isSaving}>Save</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root open={!!editingCategory} onOpenChange={(open) => { if (!open) editingCategory = null; }}>
	{#if editingCategory}
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>Edit Category</Dialog.Title>
				<Dialog.Description>Updating {editingCategory.id}</Dialog.Description>
			</Dialog.Header>
			<div class="grid gap-4 py-4">
				<div class="grid gap-2">
					<Label>Name</Label>
					<Input bind:value={editingCategory.name} placeholder="Name" />
				</div>
				<div class="grid gap-2">
					<Label>ID (Slug)</Label>
					<Input value={editingCategoryId} disabled class="bg-muted text-muted-foreground" />
					<p class="text-xs text-muted-foreground">Auto-generated from the name. Updating the name changes the slug and re-links existing products.</p>
				</div>
			</div>
			<Dialog.Footer>
				<Button variant="secondary" onclick={() => editingCategory = null}>Cancel</Button>
				<Button onclick={handleEdit} disabled={isSaving}>Update</Button>
			</Dialog.Footer>
		</Dialog.Content>
	{/if}
</Dialog.Root>

<AlertDialog.Root open={deleteTarget !== null} onOpenChange={(open) => { if (!open) deleteTarget = null; }}>
	{#if deleteTarget}
		<AlertDialog.Content>
			<AlertDialog.Header>
				<AlertDialog.Title>Delete category?</AlertDialog.Title>
				<AlertDialog.Description>
					Are you sure you want to delete <span class="font-medium">{deleteTarget.name}</span>? This action cannot be undone.
				</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel onclick={() => (deleteTarget = null)}>Cancel</AlertDialog.Cancel>
				<AlertDialog.Action
					onclick={() => {
						const id = deleteTarget?.id;
						deleteTarget = null;
						if (id) handleDelete(id);
					}}
				>
					Delete
				</AlertDialog.Action>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	{/if}
</AlertDialog.Root>
