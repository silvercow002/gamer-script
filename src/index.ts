export interface Env {
	USER_ACCOUNT: string;
	USER_PASSWORD: string;
}

export default {
	// 1. 定時觸發 (由 wrangler.jsonc 中的 cron 決定)
	async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
		console.log("開始執行定時簽到任務...");
		const result = await doSignIn(env);
		console.log(result.message);
	},

	// 2. 手動觸發 (造訪 Worker 網址即可測試)
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const result = await doSignIn(env);
		return new Response(JSON.stringify(result, null, 4), {
			headers: { "Content-Type": "application/json; charset=utf-8" },
		});
	},
};

/**
 * 核心簽到邏輯
 */
async function doSignIn(env: Env) {
	const userAgent = 'Bahadroid (https://www.gamer.com.tw/)';
	
	try {
		// --- 第一步：登入並獲取 BAHARUNE Cookie ---
		const loginFormData = new URLSearchParams();
		loginFormData.append('uid', env.USER_ACCOUNT);
		loginFormData.append('passwd', env.USER_PASSWORD);
		loginFormData.append('vcode', '7045');

		const loginResp = await fetch('https://api.gamer.com.tw/mobile_app/user/v3/do_login.php', {
			method: 'POST',
			headers: {
				'User-Agent': userAgent,
				'Cookie': 'ckAPP_VCODE=7045',
				'Content-Type': 'application/x-www-form-urlencoded',
			},
			body: loginFormData,
		});

		// 獲取 Cookie (BAHARUNE)
		const setCookie = loginResp.headers.get('set-cookie') || '';
		const runeMatch = setCookie.match(/BAHARUNE=([^;]+)/);
		const rune = runeMatch ? runeMatch[1] : null;

		if (!rune) {
			return {
				success: false,
				message: '登入失敗：未能取得 BAHARUNE。請檢查帳號密碼，並確認已關閉兩步驟驗證。',
				timestamp: new Date().toLocaleString(),
			};
		}

		const cookieHeader = `BAHARUNE=${rune}`;

		// --- 第二步：獲取 CSRF Token ---
		const tokenResp = await fetch('https://www.gamer.com.tw/ajax/get_csrf_token.php', {
			headers: {
				'User-Agent': userAgent,
				'Cookie': cookieHeader,
			},
		});
		const token = await tokenResp.text();

		if (!token) {
			return {
				success: false,
				message: '登入成功但無法取得 CSRF Token。',
				timestamp: new Date().toLocaleString(),
			};
		}

		// --- 第三步：執行簽到 ---
		const signInFormData = new URLSearchParams();
		signInFormData.append('action', '1');
		signInFormData.append('token', token);

		const signInResp = await fetch('https://www.gamer.com.tw/ajax/signin.php', {
			method: 'POST',
			headers: {
				'User-Agent': userAgent,
				'Cookie': cookieHeader,
				'Content-Type': 'application/x-www-form-urlencoded',
			},
			body: signInFormData,
		});

		const result: any = await signInResp.json();
		const msg = result.error ? result.error.message : '每日簽到已達成';

		return {
			success: true,
			message: msg,
			details: result,
			timestamp: new Date().toLocaleString(),
		};

	} catch (error: any) {
		return {
			success: false,
			message: `程式執行異常: ${error.message}`,
			timestamp: new Date().toLocaleString(),
		};
	}
}