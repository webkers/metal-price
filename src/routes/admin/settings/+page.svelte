<script>
	let settings = {
		siteName: 'Metal Price',
		siteDescription: '고철 가격 견적 시스템',
		currency: 'KRW',
		defaultLanguage: 'ko',
		emailNotifications: true,
		priceAlerts: true,
		autoBackup: true,
		backupInterval: '24',
		maintenanceMode: false,
		maxFileSize: '10',
		allowedFileTypes: 'jpg,jpeg,png,webp',
		cacheEnabled: true,
		cacheDuration: '3600'
	};

	let isDirty = false;
	let isSaving = false;

	function handleInputChange() {
		isDirty = true;
	}

	async function handleSaveSettings() {
		isSaving = true;

		// Simulate API call
		await new Promise(resolve => setTimeout(resolve, 1000));

		isSaving = false;
		isDirty = false;

		// Show success message (you can implement a proper notification system)
		alert('설정이 성공적으로 저장되었습니다.');
	}

	function handleResetSettings() {
		if (confirm('모든 설정을 기본값으로 되돌리시겠습니까?')) {
			settings = {
				siteName: 'Metal Price',
				siteDescription: '고철 가격 견적 시스템',
				currency: 'KRW',
				defaultLanguage: 'ko',
				emailNotifications: true,
				priceAlerts: true,
				autoBackup: true,
				backupInterval: '24',
				maintenanceMode: false,
				maxFileSize: '10',
				allowedFileTypes: 'jpg,jpeg,png,webp',
				cacheEnabled: true,
				cacheDuration: '3600'
			};
			isDirty = true;
		}
	}
</script>

<svelte:head>
	<title>설정 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-4xl">
	<!-- Header -->
	<div class="mb-8">
		<h1 class="text-2xl font-bold notion-text-primary mb-2">시스템 설정</h1>
		<p class="notion-text-secondary">애플리케이션의 전반적인 설정을 관리합니다.</p>
	</div>

	<!-- Settings Form -->
	<div class="space-y-8">
		<!-- General Settings -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">일반 설정</h2>
			<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
				<div>
					<label class="block notion-text-secondary text-sm font-medium mb-2">사이트 이름</label>
					<input
						type="text"
						bind:value={settings.siteName}
						oninput={handleInputChange}
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>
				<div>
					<label class="block notion-text-secondary text-sm font-medium mb-2">기본 통화</label>
					<select
						bind:value={settings.currency}
						onchange={handleInputChange}
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary"
					>
						<option value="KRW">한국 원 (KRW)</option>
						<option value="USD">미국 달러 (USD)</option>
						<option value="EUR">유로 (EUR)</option>
						<option value="JPY">일본 엔 (JPY)</option>
					</select>
				</div>
				<div class="md:col-span-2">
					<label class="block notion-text-secondary text-sm font-medium mb-2">사이트 설명</label>
					<textarea
						bind:value={settings.siteDescription}
						oninput={handleInputChange}
						rows="3"
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
					></textarea>
				</div>
				<div>
					<label class="block notion-text-secondary text-sm font-medium mb-2">기본 언어</label>
					<select
						bind:value={settings.defaultLanguage}
						onchange={handleInputChange}
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary"
					>
						<option value="ko">한국어</option>
						<option value="en">English</option>
						<option value="ja">日本語</option>
					</select>
				</div>
			</div>
		</div>

		<!-- Notification Settings -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">알림 설정</h2>
			<div class="space-y-4">
				<div class="flex items-center justify-between">
					<div>
						<h3 class="notion-text-primary font-medium">이메일 알림</h3>
						<p class="notion-text-secondary text-sm">시스템 이벤트에 대한 이메일 알림을 받습니다.</p>
					</div>
					<label class="relative inline-flex items-center cursor-pointer">
						<input
							type="checkbox"
							bind:checked={settings.emailNotifications}
							onchange={handleInputChange}
							class="sr-only peer"
						/>
						<div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
					</label>
				</div>
				<div class="flex items-center justify-between">
					<div>
						<h3 class="notion-text-primary font-medium">가격 변동 알림</h3>
						<p class="notion-text-secondary text-sm">금속 가격이 크게 변동될 때 알림을 받습니다.</p>
					</div>
					<label class="relative inline-flex items-center cursor-pointer">
						<input
							type="checkbox"
							bind:checked={settings.priceAlerts}
							onchange={handleInputChange}
							class="sr-only peer"
						/>
						<div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
					</label>
				</div>
			</div>
		</div>

		<!-- Backup Settings -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">백업 설정</h2>
			<div class="space-y-6">
				<div class="flex items-center justify-between">
					<div>
						<h3 class="notion-text-primary font-medium">자동 백업</h3>
						<p class="notion-text-secondary text-sm">정기적으로 데이터베이스를 자동 백업합니다.</p>
					</div>
					<label class="relative inline-flex items-center cursor-pointer">
						<input
							type="checkbox"
							bind:checked={settings.autoBackup}
							onchange={handleInputChange}
							class="sr-only peer"
						/>
						<div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
					</label>
				</div>
				{#if settings.autoBackup}
					<div>
						<label class="block notion-text-secondary text-sm font-medium mb-2">백업 주기 (시간)</label>
						<select
							bind:value={settings.backupInterval}
							onchange={handleInputChange}
							class="w-full max-w-xs px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary"
						>
							<option value="6">6시간마다</option>
							<option value="12">12시간마다</option>
							<option value="24">24시간마다</option>
							<option value="72">3일마다</option>
							<option value="168">7일마다</option>
						</select>
					</div>
				{/if}
			</div>
		</div>

		<!-- File Upload Settings -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">파일 업로드 설정</h2>
			<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
				<div>
					<label class="block notion-text-secondary text-sm font-medium mb-2">최대 파일 크기 (MB)</label>
					<input
						type="number"
						bind:value={settings.maxFileSize}
						oninput={handleInputChange}
						min="1"
						max="100"
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>
				<div>
					<label class="block notion-text-secondary text-sm font-medium mb-2">허용 파일 형식</label>
					<input
						type="text"
						bind:value={settings.allowedFileTypes}
						oninput={handleInputChange}
						placeholder="jpg,png,gif"
						class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
					<p class="notion-text-tertiary text-xs mt-1">쉼표로 구분하여 입력하세요</p>
				</div>
			</div>
		</div>

		<!-- Performance Settings -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">성능 설정</h2>
			<div class="space-y-6">
				<div class="flex items-center justify-between">
					<div>
						<h3 class="notion-text-primary font-medium">캐시 활성화</h3>
						<p class="notion-text-secondary text-sm">응답 속도를 향상시키기 위해 캐시를 사용합니다.</p>
					</div>
					<label class="relative inline-flex items-center cursor-pointer">
						<input
							type="checkbox"
							bind:checked={settings.cacheEnabled}
							onchange={handleInputChange}
							class="sr-only peer"
						/>
						<div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
					</label>
				</div>
				{#if settings.cacheEnabled}
					<div>
						<label class="block notion-text-secondary text-sm font-medium mb-2">캐시 지속 시간 (초)</label>
						<input
							type="number"
							bind:value={settings.cacheDuration}
							oninput={handleInputChange}
							min="60"
							max="86400"
							class="w-full max-w-xs px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
				{/if}
			</div>
		</div>

		<!-- Maintenance Mode -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">유지보수</h2>
			<div class="space-y-4">
				<div class="flex items-center justify-between">
					<div>
						<h3 class="notion-text-primary font-medium">유지보수 모드</h3>
						<p class="notion-text-secondary text-sm">사이트를 일시적으로 비활성화합니다.</p>
					</div>
					<label class="relative inline-flex items-center cursor-pointer">
						<input
							type="checkbox"
							bind:checked={settings.maintenanceMode}
							onchange={handleInputChange}
							class="sr-only peer"
						/>
						<div class="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-red-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-600"></div>
					</label>
				</div>
				{#if settings.maintenanceMode}
					<div class="p-4 bg-red-50 border border-red-200 rounded-md">
						<p class="text-red-800 text-sm">⚠️ 유지보수 모드가 활성화되면 관리자를 제외한 모든 사용자가 사이트에 접근할 수 없습니다.</p>
					</div>
				{/if}
			</div>
		</div>
	</div>

	<!-- Action Buttons -->
	<div class="flex gap-4 mt-8 pt-6 border-t notion-border">
		<button
			class="notion-button disabled:opacity-50 disabled:cursor-not-allowed"
			onclick={handleSaveSettings}
			disabled={!isDirty || isSaving}
		>
			{isSaving ? '저장 중...' : '변경사항 저장'}
		</button>
		<button
			class="notion-button-secondary"
			onclick={handleResetSettings}
		>
			기본값으로 재설정
		</button>
		{#if isDirty}
			<p class="notion-text-secondary text-sm self-center">저장하지 않은 변경사항이 있습니다.</p>
		{/if}
	</div>
</div>