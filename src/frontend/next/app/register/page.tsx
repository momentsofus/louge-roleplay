import { SiteChrome } from '@/components/SiteChrome';
import { backendAction } from '@/lib/backend';

export const metadata = { title: '注册 - 楼阁' };

export default function RegisterPage() {
  return (
    <SiteChrome>
      <section className="auth-section">
        <div className="auth-copy">
          <p className="eyebrow">创建账号</p>
          <h1>给你的故事留一个固定的位置。</h1>
          <p className="hero__lead">注册后可以创建角色、收藏公开设定，并持续保存每一段对话。</p>
        </div>
        <form className="form-card" method="POST" action={backendAction('/register')}>
          <label>
            <span>用户名</span>
            <input name="username" required maxLength={50} placeholder="取一个名字" autoComplete="username" />
          </label>
          <label>
            <span>密码</span>
            <input name="password" type="password" required minLength={6} maxLength={100} placeholder="至少 6 位" autoComplete="new-password" />
          </label>
          <label>
            <span>注册方式</span>
            <select name="countryType" defaultValue="domestic">
              <option value="domestic">国内手机号</option>
              <option value="international">邮箱</option>
            </select>
          </label>
          <label>
            <span>手机号</span>
            <input name="phone" inputMode="tel" placeholder="国内手机号" autoComplete="tel" />
          </label>
          <label>
            <span>短信验证码</span>
            <input name="phoneCode" inputMode="numeric" placeholder="验证码" />
          </label>
          <label>
            <span>邮箱</span>
            <input name="email" type="email" placeholder="邮箱，可选或用于海外注册" autoComplete="email" />
          </label>
          <label>
            <span>邮箱验证码</span>
            <input name="emailCode" inputMode="numeric" placeholder="验证码" />
          </label>
          <button className="button" type="submit">注册</button>
          <p className="form-note">已经有账号？<a href="/login">去登录</a></p>
        </form>
      </section>
    </SiteChrome>
  );
}
