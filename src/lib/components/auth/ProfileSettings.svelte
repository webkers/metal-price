<script>
	import { auth, profile as profileStore } from '$lib/stores/auth';
	import { supabase } from '$lib/supabase';

	let loading = $state(false);
	let uploading = $state(false);
	let message = $state('');
	let messageType = $state('');
	let showDeleteModal = $state(false);
	let deleteConfirmText = $state('');

	// Profile fields
	let fullName = $state($profileStore?.full_name || '');
	let username = $state($profileStore?.username || '');
	let phone = $state($profileStore?.phone || '');
	let company = $state($profileStore?.company || '');
	let avatarUrl = $state($profileStore?.avatar_url || '');
	let avatarFile = $state(null);

	// Password change fields
	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmNewPassword = $state('');

	$effect(() => {
		if ($profileStore) {
			fullName = $profileStore.full_name || '';
			username = $profileStore.username || '';
			phone = $profileStore.phone || '';
			company = $profileStore.company || '';
			avatarUrl = $profileStore.avatar_url || '';
		}
	});

	async function updateProfile() {
		loading = true;
		message = '';

		try {
			// 아바타 업로드
			if (avatarFile) {
				const fileExt = avatarFile.name.split('.').pop();
				const fileName = `${$profileStore.id}-${Date.now()}.${fileExt}`;
				const { error: uploadError } = await supabase.storage
					.from('avatars')
					.upload(fileName, avatarFile);

				if (uploadError) throw uploadError;

				// 기존 아바타 삭제
				if ($profileStore.avatar_url) {
					await supabase.storage
						.from('avatars')
						.remove([$profileStore.avatar_url]);
				}

				avatarUrl = fileName;
			}

			const { error } = await auth.updateProfile({
				full_name: fullName,
				username,
				phone,
				company,
				avatar_url: avatarUrl
			});

			if (error) throw error;

			messageType = 'success';
			message = '프로필이 성공적으로 업데이트되었습니다.';
		} catch (error) {
			messageType = 'error';
			message = error.message;
		} finally {
			loading = false;
		}
	}

	async function updatePassword() {
		if (newPassword !== confirmNewPassword) {
			messageType = 'error';
			message = '새 비밀번호가 일치하지 않습니다.';
			return;
		}

		if (newPassword.length < 6) {
			messageType = 'error';
			message = '비밀번호는 최소 6자 이상이어야 합니다.';
			return;
		}

		loading = true;
		message = '';

		try {
			const { error } = await auth.updatePassword(newPassword);
			if (error) throw error;

			messageType = 'success';
			message = '비밀번호가 성공적으로 변경되었습니다.';

			// Clear password fields
			currentPassword = '';
			newPassword = '';
			confirmNewPassword = '';
		} catch (error) {
			messageType = 'error';
			message = error.message;
		} finally {
			loading = false;
		}
	}

	async function deleteAccount() {
		if (deleteConfirmText !== 'DELETE') {
			messageType = 'error';
			message = '확인 텍스트를 정확히 입력해주세요.';
			return;
		}

		loading = true;
		message = '';

		try {
			const { error } = await auth.deleteAccount();
			if (error) throw error;

			// 로그아웃 후 메인 페이지로 이동
			window.location.href = '/';
		} catch (error) {
			messageType = 'error';
			message = error.message;
			loading = false;
		}
	}

	function handleAvatarChange(event) {
		const file = event.target.files?.[0];
		if (file) {
			if (file.size > 2 * 1024 * 1024) {
				messageType = 'error';
				message = '이미지 파일은 2MB 이하여야 합니다.';
				return;
			}
			avatarFile = file;

			// Preview
			const reader = new FileReader();
			reader.onload = (e) => {
				avatarUrl = e.target.result;
			};
			reader.readAsDataURL(file);
		}
	}

	function getAvatarUrl(path) {
		if (!path) return null;
		if (path.startsWith('data:')) return path; // Preview
		return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
	}
</script>

<div class="max-w-4xl mx-auto p-6">
	<div class="notion-card">
		<div class="p-6 border-b border-gray-200">
			<h2 class="text-2xl font-bold text-gray-900">프로필 설정</h2>
			<p class="mt-1 text-sm text-gray-600">계정 정보를 관리하고 설정을 변경할 수 있습니다.</p>
		</div>

		{#if message}
			<div class="m-6 p-4 rounded-lg {messageType === 'success' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}">
				{message}
			</div>
		{/if}

		<!-- Profile Information -->
		<div class="p-6 space-y-6">
			<div>
				<h3 class="text-lg font-medium text-gray-900 mb-4">프로필 정보</h3>

				<!-- Avatar Upload -->
				<div class="flex items-center space-x-6 mb-6">
					<div class="relative">
						{#if avatarUrl}
							<img
								src={getAvatarUrl(avatarUrl)}
								alt="Avatar"
								class="w-24 h-24 rounded-full object-cover border-2 border-gray-200"
							/>
						{:else}
							<div class="w-24 h-24 rounded-full bg-gray-200 flex items-center justify-center">
								<svg class="w-12 h-12 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
									<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
								</svg>
							</div>
						{/if}
					</div>
					<div>
						<label for="avatar" class="notion-button-secondary cursor-pointer">
							프로필 사진 변경
						</label>
						<input
							id="avatar"
							type="file"
							accept="image/*"
							onchange={handleAvatarChange}
							class="hidden"
						/>
						<p class="text-xs text-gray-500 mt-1">JPG, PNG 최대 2MB</p>
					</div>
				</div>

				<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
					<div>
						<label for="fullName" class="block text-sm font-medium text-gray-700 mb-1">
							이름
						</label>
						<input
							id="fullName"
							type="text"
							bind:value={fullName}
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div>
						<label for="username" class="block text-sm font-medium text-gray-700 mb-1">
							사용자명
						</label>
						<input
							id="username"
							type="text"
							bind:value={username}
							minlength="3"
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div>
						<label for="phone" class="block text-sm font-medium text-gray-700 mb-1">
							전화번호
						</label>
						<input
							id="phone"
							type="tel"
							bind:value={phone}
							placeholder="010-0000-0000"
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div>
						<label for="company" class="block text-sm font-medium text-gray-700 mb-1">
							회사명
						</label>
						<input
							id="company"
							type="text"
							bind:value={company}
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div>
						<label class="block text-sm font-medium text-gray-700 mb-1">
							이메일
						</label>
						<input
							type="email"
							value={$profileStore?.email}
							disabled
							class="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-500"
						/>
					</div>

					<div>
						<label class="block text-sm font-medium text-gray-700 mb-1">
							권한
						</label>
						<input
							type="text"
							value={$profileStore?.role === 'admin' ? '관리자' : '일반 사용자'}
							disabled
							class="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-500"
						/>
					</div>
				</div>

				<div class="mt-6">
					<button
						type="button"
						onclick={updateProfile}
						disabled={loading}
						class="notion-button"
					>
						{loading ? '저장 중...' : '프로필 저장'}
					</button>
				</div>
			</div>

			<!-- Password Change -->
			<div class="border-t border-gray-200 pt-6">
				<h3 class="text-lg font-medium text-gray-900 mb-4">비밀번호 변경</h3>

				<div class="space-y-4 max-w-md">
					<div>
						<label for="newPassword" class="block text-sm font-medium text-gray-700 mb-1">
							새 비밀번호
						</label>
						<input
							id="newPassword"
							type="password"
							bind:value={newPassword}
							minlength="6"
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div>
						<label for="confirmNewPassword" class="block text-sm font-medium text-gray-700 mb-1">
							새 비밀번호 확인
						</label>
						<input
							id="confirmNewPassword"
							type="password"
							bind:value={confirmNewPassword}
							minlength="6"
							class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<button
						type="button"
						onclick={updatePassword}
						disabled={loading || !newPassword || !confirmNewPassword}
						class="notion-button"
					>
						비밀번호 변경
					</button>
				</div>
			</div>

			<!-- Danger Zone -->
			<div class="border-t border-gray-200 pt-6">
				<h3 class="text-lg font-medium text-red-600 mb-4">위험 구역</h3>

				<div class="p-4 border border-red-200 rounded-lg bg-red-50">
					<h4 class="text-sm font-medium text-red-800 mb-2">계정 삭제</h4>
					<p class="text-sm text-red-600 mb-4">
						계정을 삭제하면 모든 데이터가 영구적으로 삭제되며 복구할 수 없습니다.
					</p>
					<button
						type="button"
						onclick={() => showDeleteModal = true}
						class="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
					>
						계정 삭제
					</button>
				</div>
			</div>
		</div>
	</div>
</div>

<!-- Delete Account Modal -->
{#if showDeleteModal}
	<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
		<div class="notion-card max-w-md w-full p-6">
			<h3 class="text-xl font-bold text-gray-900 mb-4">계정 삭제 확인</h3>

			<p class="text-sm text-gray-600 mb-4">
				정말로 계정을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
			</p>

			<p class="text-sm text-gray-700 mb-2">
				계정을 삭제하려면 아래에 <strong>DELETE</strong>를 입력하세요:
			</p>

			<input
				type="text"
				bind:value={deleteConfirmText}
				placeholder="DELETE"
				class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 mb-4"
			/>

			<div class="flex gap-3">
				<button
					type="button"
					onclick={() => { showDeleteModal = false; deleteConfirmText = ''; }}
					class="notion-button-secondary flex-1"
				>
					취소
				</button>
				<button
					type="button"
					onclick={deleteAccount}
					disabled={loading || deleteConfirmText !== 'DELETE'}
					class="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
				>
					{loading ? '삭제 중...' : '계정 삭제'}
				</button>
			</div>
		</div>
	</div>
{/if}