export async function load({ locals: { user, profile } }) {
	return {
		user,
		profile
	};
}