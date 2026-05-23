import { SiteChrome } from '@/components/SiteChrome';
import { backendAction } from '@/lib/backend';

export const metadata = { title: '登录 - 楼阁' };

export default function LoginPage() {
  return (
    <SiteChrome>
      <section className="auth-section">
        <div className="auth-copy">
          <p className="eyebrow">欢迎回来</p>
          <h1>回到你的角色与故事里。</h1>
          <p className="hero__lead">继续之前的对话，整理你的角色，或者开始一段新的相遇。</p>
        </div>
        <form className="form-card" method="POST" action={backendAction('/login')}>
          <label>
            <span>账号</span>
            <input name="login" required maxLength={120} placeholder="用户名 / 邮箱 / 手机号" autoComplete="username" />
          </label>
          <label>
            <span>密码</span>
            <input name="password" type="password" required maxLength={100} placeholder="输入密码" autoComplete="current-password" />
          </label>
          <button className="button" type="submit">登录</button>
          <p className="form-note">还没有账号？<a href="/register">去注册</a></p>
        </form>
      </section>
    </SiteChrome>
  );
}
