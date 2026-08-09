/**
 * 演绎卧底 · 场景短语库：平民和卧底拿到同场景、对象或结果不同的两个短语，
 * 不写具体动作和表情，怎么演全靠玩家自己发挥。30 组。
 */

export interface ScenePair {
  civilian: string;
  undercover: string;
}

export const sceneDeck: ScenePair[] = [
  { civilian: '咖啡厅等朋友迟到', undercover: '咖啡厅等相亲对象迟到' },
  { civilian: '电梯里遇到暗恋的人', undercover: '电梯里遇到前任' },
  { civilian: '深夜宿舍讲鬼故事', undercover: '深夜宿舍突然停电' },
  { civilian: '家长会等老师夸孩子', undercover: '家长会等老师告状' },
  { civilian: '机场等偶像出闸', undercover: '机场等久别的家人' },
  { civilian: '婚礼上致伴郎词很紧张', undercover: '婚礼上致伴娘词很紧张' },
  { civilian: '同学聚会遇到暗恋对象', undercover: '同学聚会遇到欠钱不还的人' },
  { civilian: '面试路上迟到狂奔', undercover: '面试路上偶遇竞争对手' },
  { civilian: '超市结账被算错账', undercover: '超市结账被插队' },
  { civilian: '相亲桌上聊得很投机', undercover: '相亲桌上发现是老同学' },
  { civilian: '深夜厨房偷吃怕被发现', undercover: '深夜厨房偷吃已被抓包' },
  { civilian: '高铁上邻座打呼噜', undercover: '高铁上邻座一直大声打电话' },
  { civilian: '健身房偶遇暗恋对象', undercover: '健身房偶遇前任' },
  { civilian: '医院候诊等自己的体检报告', undercover: '医院候诊陪家人等结果' },
  { civilian: '停车场找不到自己的车', undercover: '停车场发现车被剐蹭' },
  { civilian: '电梯里跟老板独处很尴尬', undercover: '电梯里跟暗恋对象独处很紧张' },
  { civilian: '图书馆抢座位抢到了', undercover: '图书馆抢座位没抢到' },
  { civilian: '网吧包夜打游戏赢了', undercover: '网吧包夜打游戏输惨了' },
  { civilian: '生日会等惊喜蛋糕', undercover: '生日会假装不知道有惊喜' },
  { civilian: '演唱会门口捡到黄牛票', undercover: '演唱会门口没抢到票' },
  { civilian: '火锅店和朋友吃到扶墙', undercover: '火锅店和陌生人拼桌' },
  { civilian: '相亲角被父母安排很抗拒', undercover: '相亲角被父母安排很期待' },
  { civilian: '茶水间听到同事说自己坏话', undercover: '茶水间听到自己升职的消息' },
  { civilian: '公司年会抽中大奖很惊喜', undercover: '公司年会被点名上台表演' },
  { civilian: '深夜便利店买醉后的关东煮', undercover: '深夜便利店偶遇加班的同事' },
  { civilian: '被相亲对象放鸽子很失落', undercover: '被好朋友放鸽子很生气' },
  { civilian: '面试官问离职原因很心虚', undercover: '面试官问期望薪资很纠结' },
  { civilian: '出门时想起忘带钥匙', undercover: '出门时发现手机只剩1%电' },
  { civilian: '台风天等外卖迟迟不到', undercover: '台风天等快递迟迟不到' },
  { civilian: '春运抢票抢到了很激动', undercover: '春运抢票没抢到很崩溃' },
];
