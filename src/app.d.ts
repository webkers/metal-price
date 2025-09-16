import { SupabaseClient, Session } from '@supabase/supabase-js';

// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			supabase: SupabaseClient;
			session: Session | null;
			user: User | null;
			profile: Profile | null;
		}
		interface PageData {
			session: Session | null;
			profile: Profile | null;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

interface Profile {
	id: string;
	email: string;
	full_name: string | null;
	username: string | null;
	avatar_url: string | null;
	role: 'user' | 'admin';
	phone: string | null;
	company: string | null;
	created_at: string;
	updated_at: string;
}

export {};