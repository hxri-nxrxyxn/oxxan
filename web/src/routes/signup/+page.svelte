<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import SimilarProducts from '$lib/components/SimilarProducts.svelte';
	import { toast } from '$lib/toast.svelte';
	import { auth } from '$lib/auth.svelte';
	import { API_BASE } from '$lib/config';

	let name = $state("");
	let email = $state("");
	let password = $state("");
	let isSubmitting = $state(false);

	async function handleSubmit(e: Event) {
		e.preventDefault();
		if (!name || !email || !password) {
			toast.show("Please fill in all fields.");
			return;
		}

		isSubmitting = true;
		try {
			const res = await fetch(`${API_BASE}/auth/signup`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name, email, password })
			});

			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Failed to sign up.");
			}
			auth.login(data.token);
			toast.show("Account created successfully!");
			// In a real app, redirect or login
			name = "";
			email = "";
			password = "";
			window.location.href = '/';
		} catch (err: unknown) {
			if (err instanceof Error) {
				toast.show(err.message);
			} else {
				toast.show("An unknown error occurred.");
			}
		} finally {
			isSubmitting = false;
		}
	}
</script>

<svelte:head>
	<title>Sign Up | Oxxan Sports</title>
	<link rel="canonical" href="https://oxxansports.com/signup" />
	<meta name="description" content="Create your Oxxan Sports account." />
</svelte:head>

<main class="auth">
	<div class="auth__desc">
		<div class="auth__desc-text">
			<h1>Sign Up</h1>
			<p>Join the Oxxan Sports family and start your journey in performance footwear. Creating an account lets you track orders, save your favourite pairs, and check out faster.</p>
		</div>
		<!-- <div class="auth__desc-image">
			<img src="/assets/types/banner-2.webp" alt="signup">
		</div> -->
	</div>
	<div class="auth__form">
		<form class="auth__fieldset" onsubmit={handleSubmit} autocomplete="off">
			<Field label="NAME">
				<input
					type="text"
					placeholder="e.g. Aarav Sharma"
					aria-label="Name"
					autocomplete="off"
					bind:value={name}
				/>
			</Field>

			<Field label="EMAIL">
				<input
					type="email"
					placeholder="e.g. aarav.sharma@example.com"
					aria-label="Email"
					autocomplete="off"
					bind:value={email}
				/>
			</Field>

			<Field label="PASSWORD">
				<input
					type="password"
					placeholder="e.g. 8+ characters, letters & numbers"
					aria-label="Password"
					autocomplete="off"
					bind:value={password}
				/>
			</Field>

			<Field>
				<input
					type="submit"
					value={isSubmitting ? "CREATING..." : "CREATE ACCOUNT"}
					aria-label="Sign Up"
					class="btn btn--primary"
					disabled={isSubmitting}
				/>
			</Field>
			
			<div class="auth__switch">
				<p>Already have an account? <a href="/signin">Sign In &rarr;</a></p>
			</div>
		</form>
	</div>
</main>

<SimilarProducts />

<style>
	.auth {
		display: flex;
		justify-content: space-between;
	}

	.auth__desc {
		width: 40%;
	}
	
	.auth__desc h1 {
		color: var(--color-primary);
	}

	.auth__desc p {
		margin: var(--spacing-md) 0;
		color: var(--color-secondary);
	}

	/* .auth__desc-image {
		margin-top: var(--spacing-lg);
		background-color: var(--color-input);
		aspect-ratio: 4 / 3;
	}

	.auth__desc-image img {
		height: 100%;
		width: 100%;
		object-fit: cover;
	} */

	.auth__form {
		width: 40%;
	}

	.auth__fieldset {
		width: 100%;
		padding: var(--spacing-lg);
		background-color: var(--color-surface);
	}

	.auth__switch {
		margin-top: var(--spacing-lg);
		text-align: center;
	}

	.auth__switch p {
		color: var(--color-secondary);
	}

	.auth__switch a {
		color: var(--color-primary);
		text-decoration: none;
		font-weight: 500;
	}

	.auth__switch a:hover {
		text-decoration: underline;
	}

	.btn {
		width: 100%;
		cursor: pointer;
		margin-top: var(--spacing-sm);
	}
	
	@media (max-width: 768px) {
		.auth {
			flex-direction: column;
			gap: var(--spacing-xl);
		}
		
		.auth__desc, .auth__form {
			width: 100%;
		}
	}
</style>
