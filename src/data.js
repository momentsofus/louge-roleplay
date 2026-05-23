export const version = 'v20260523-enterprise-ejs-1940';

export const navGroups = [
  { title: '主导航', items: [
    { id: 'home', label: '首页', path: '/', icon: 'home', badge: '' },
    { id: 'chat', label: '对话', path: '/chat', icon: 'message', badge: '12' },
    { id: 'characters', label: '我的角色', path: '/characters', icon: 'user', badge: '' },
    { id: 'plaza', label: '公共广场', path: '/plaza', icon: 'compass', badge: '' },
    { id: 'memory', label: '记忆库', path: '/memory', icon: 'spark', badge: '' },
  ]},
  { title: '个人', items: [
    { id: 'profile', label: '个人资料', path: '/profile', icon: 'user', badge: '' },
    { id: 'prefs', label: '偏好设置', path: '/settings', icon: 'gear', badge: '' },
    { id: 'security', label: '安全中心', path: '/security', icon: 'lock', badge: '' },
    { id: 'tickets', label: '工单', path: '/tickets', icon: 'message', badge: '2' },
  ]},
  { title: '管理', items: [
    { id: 'console', label: '控制台', path: '/console', icon: 'grid', badge: '' },
    { id: 'notify', label: '站内通知', path: '/notifications', icon: 'panel', badge: '' },
    { id: 'plans', label: '模型与套餐', path: '/plans', icon: 'sun', badge: '' },
  ]},
];

export const stats = [
  { icon: 'chat', label: '活跃对话', value: '48', delta: '↗ 较昨日 +12%', className: 'up' },
  { icon: 'user', label: '已创建角色', value: '17', delta: '本月新增 3 位', className: '' },
  { icon: 'spark', label: '本月消息', value: '2,840', delta: '↗ 较上月 +18%', className: 'up' },
  { icon: 'clock', label: '本月配额', value: '68%', delta: '剩余 320 次调用', className: '' },
];

export const hero = {
  title: '凌霄 · 倦鸟归林',
  desc: '檐下的雨声断断续续，他抬眼看你，眸中倒映着烛火。',
  badges: ['正在加载记忆', '第 12 卷', 'RAW'],
  meta: ['2 小时前', '284 条消息', '羁绊 87%'],
};

export const characters = [
  { id: 'lingxiao', name: '凌霄', badge: '原创', level: 'RAW', desc: '江湖飘零的剑客，眉宇间带着一丝倦意，却对你格外耐心。', tags: ['古风', '武侠', '温柔'], statA: '💬 284', statB: '⭐ 87%', time: '2h ago', cover: 'linear-gradient(135deg, #6a3a4a, #2a1525)', avatar: '凌', tone: 'g-rose', status: '正在加载记忆' },
  { id: 'xinglan', name: '星澜博士', badge: '活跃', level: '深夜实验', desc: '深夜实验室里的科学家，理性又带着一丝偏执。她说她有秘密。', tags: ['现代', '悬疑', '理性'], statA: '💬 142', statB: '⭐ 64%', time: '昨天', cover: 'linear-gradient(135deg, #3a4a6a, #15202a)', avatar: '星', tone: 'g-azure', status: '等待续写' },
  { id: 'nightingale', name: '夜莺', badge: '公共', level: '第 3 章', desc: '在巴黎地下酒吧驻唱的歌手，烟嗓与琉璃眼，会给你写诗。', tags: ['复古', '浪漫', '音乐'], statA: '💬 1.2k', statB: '⭐ 92%', time: '3 天前', cover: 'linear-gradient(135deg, #4a3a6a, #251535)', avatar: '夜', tone: 'g-plum', status: '已收藏' },
  { id: 'ali', name: '阿黎', badge: '草稿', level: '日常', desc: '街边茶馆的少女老板娘，热情爽朗，永远在为今晚的客流发愁。', tags: ['日常', '治愈'], statA: '💬 0', statB: '未发布', time: '编辑中', cover: 'linear-gradient(135deg, #6a4a2a, #2a1f10)', avatar: '阿', tone: 'g-amber', status: '草稿' },
  { id: 'shuwei', name: '沈微澜', badge: '新章', level: '雨巷旧梦', desc: '纸伞压低，雨声替她藏住半句未出口的话。', tags: ['民国', '书信', '悬念'], statA: '💬 76', statB: '⭐ 81%', time: '今天', cover: 'linear-gradient(135deg, #36546a, #14212b)', avatar: '沈', tone: 'g-azure', status: '可继续' },
  { id: 'duya', name: '渡鸦', badge: '契约', level: '月下', desc: '他笑得很轻，指尖停在烛焰前：现在后悔，还来得及。', tags: ['奇幻', '契约', '暗线'], statA: '💬 219', statB: '⭐ 78%', time: '周二', cover: 'linear-gradient(135deg, #3f3154, #17121f)', avatar: '渡', tone: 'g-plum', status: '分支待选' },
];

export const conversations = [
  { name: '凌霄 · 倦鸟归林', preview: '檐下的雨声断断续续...', time: '2h', active: true, avatar: '凌', tone: 'g-rose' },
  { name: '星澜博士', preview: '这个实验数据...', time: '昨', active: false, avatar: '星', tone: 'g-azure' },
  { name: '夜莺 · 第 3 章', preview: '为你写了一首诗...', time: '3d', active: false, avatar: '夜', tone: 'g-plum' },
  { name: '林深', preview: '山中又落了一场雪', time: '1w', active: false, avatar: '林', tone: 'g-sage' },
];

export const chatMessages = [
  { role: 'other', name: '凌霄', text: '你终于来了。檐下的雨声落得很轻，我却等得很久。' },
  { role: 'me', name: '你', text: '我以为你会先休息。' },
  { role: 'other', name: '凌霄', text: '我本也想。可一想到你还会回来，便又舍不得先睡。' },
];

export const streamReply = '他垂眸笑了一下，声音很低：你若再这样看我，我会误以为今夜不是偶然重逢，而是命里早就写好的归期。';

export const plazaCards = [
  { title: '风月同舟', desc: '一段江上同行的轻悬疑故事，适合慢慢拆开。', tags: ['江湖', '同行', '慢热'], reads: '18.4k' },
  { title: '春山旧约', desc: '青梅竹马多年后重遇，句句都有未说出口的旧意。', tags: ['重逢', '书院', '日常'], reads: '12.9k' },
  { title: '灯下狐影', desc: '妖狐与书生的夜谈，温柔里藏着一点危险。', tags: ['奇幻', '夜谈', '契约'], reads: '22.1k' },
  { title: '海雾来信', desc: '一封没有署名的信，把你带回旧港的潮声里。', tags: ['悬疑', '港口', '书信'], reads: '9.7k' },
];

export const sidebarMeta = [
  ['角色', '凌霄 · 倦鸟归林'],
  ['状态', '正在加载记忆'],
  ['章节', '第 12 卷'],
  ['进度', '羁绊 87%'],
];

export const memoryItems = [
  { title: '偏好', text: '喜欢在雨夜听人把话说慢一点。', time: '今天' },
  { title: '羁绊', text: '他记得你不爱苦茶，会悄悄多添一枚蜜饯。', time: '昨天' },
  { title: '伏笔', text: '那枚玉扣出现过三次，每次都伴随风铃声。', time: '第 8 卷' },
  { title: '场景', text: '楼上东厢窗外有一树白梅，夜里香气很浅。', time: '第 12 卷' },
  { title: '选择', text: '你在雪夜没有回头，但他还是把伞留在门边。', time: '分支 A' },
];

export const notices = [
  { title: '角色记忆已整理', body: '凌霄新增 2 条可用记忆，下一次对话会自然带入。', type: 'success' },
  { title: '新故事可进入', body: '公共广场有 4 个故事与你近期偏好相近。', type: 'info' },
];

export const tickets = [
  { id: '#LG-1024', title: '角色导入格式确认', status: '待回复', time: '12 分钟前' },
  { id: '#LG-1019', title: '记忆片段合并', status: '处理中', time: '昨天' },
  { id: '#LG-1007', title: '对话分支恢复', status: '已完成', time: '周一' },
];

export const plans = [
  { name: '月下', desc: '适合轻量日常与短篇故事', quota: '2,000 条/月', active: false },
  { name: '听雪', desc: '更长上下文与更多角色收藏', quota: '10,000 条/月', active: true },
  { name: '归云', desc: '面向深度长篇与多分支叙事', quota: '50,000 条/月', active: false },
];
