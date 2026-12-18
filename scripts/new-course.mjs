// node scripts/new-course.mjs sales-visit "客户拜访准备" "第四课"
import { readFileSync, writeFileSync } from 'node:fs';

const [id,title,lesson = '新课'] = process.argv.slice(2);
if (!id || !/^[a-z][a-z0-9-]*$/.test(id) || id in {} || !title) {
  console.error('用法：node scripts/new-course.mjs sales-visit "客户拜访准备" "第四课"');
  process.exit(1);
}
const html = new URL('../public/index.html', import.meta.url);
const file = new URL('../public/courses/' + id + '.js', import.meta.url);
const marker = '<!-- 新课程入口 -->';
const before = readFileSync(html, 'utf8');
if (!before.includes(marker) || before.includes('courses/' + id + '.js')) {
  throw Error('找不到入口标记，或课程 ID 已经存在。');
}

const course = {
  id, title, lesson, demoLabel:'课堂案例', author:'任宵慷（杏仁）',
  start:'prepare', project:['context','goal'],
  intro:'从准备工作开始，再和 AI 一起检查你的方案。',
  fields:{
    context:['任务背景','在什么场景下，需要做什么？',2],
    goal:['目标','希望交出什么成果？',2],
    decision:['我的选择','哪一件事最重要？',2]
  },
  sample:{context:'明天要拜访一位首次见面的客户。',goal:'准备 3 个有助于了解真实需求的问题。'},
  steps:[
    {
      id:'prepare',group:'练习',name:'准备任务',title:'先把任务说清楚',
      lead:'检查背景与目标，补上 AI 不知道的情况。',
      fields:['context','goal'],outputs:['decision'],
      prompt:'背景为{{context}}\n我的目标为{{goal}}\n请列出 3 个候选问题，分别说明它们能改变什么决定。区分事实与猜测。',
      question:'你先问哪一个？',tip:'选好后写在下方，留给下一步使用。',help:'可以用自己的真实场景替换示例。'
    },
    {
      id:'verify',group:'练习',name:'检查方案',title:'这个问题真的有用吗？',
      lead:'换个角度检查刚才的决定。',fields:['decision','goal'],
      prompt:'我的目标是{{goal}}。我准备先问{{decision}}。假设有两种相反的回答，我接下来的行动有何不同？',
      question:'你会修改还是保留？',tip:'用自己的话说出原因。'
    }
  ]
};
const script = 'window.ClassroomCourses.push(' + JSON.stringify(course,null,2) + ');\n';
writeFileSync(file,script,{flag:'wx'});
writeFileSync(html,before.replace(marker, '<script src="courses/'+id+'.js"></script>\n  '+marker));
console.log('已添加 public/courses/'+id+'.js，请替换示例后运行 node --test。');
