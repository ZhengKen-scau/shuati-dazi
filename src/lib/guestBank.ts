import type { ParsedQuestion } from '../types'

function choice(stem:string, choices:string[], answer:string, explanation:string):ParsedQuestion {
  return {type:answer.length===1?'single':'multiple', stem,
    options:choices.map((text,i)=>({key:'ABCD'[i],text})),answer:[...answer],explanation}
}
function judge(stem:string, answer:boolean, explanation:string):ParsedQuestion {
  return {type:'judge',stem,options:[{key:'T',text:'正确'},{key:'F',text:'错误'}],answer:[answer?'T':'F'],explanation}
}
function written(type:'term'|'essay',stem:string,answer:string,explanation:string,exam_kind?:'short'|'comprehensive'):ParsedQuestion {
  return { type,stem,options:[],answer:[answer],explanation,exam_kind }
}

export const sampleTitle = '测量学入门 · 12 道体验题'
export const sampleQuestions: ParsedQuestion[] = [
  choice('在比例尺为 1∶1000 的地图上，图上 1 厘米对应实地多长的水平距离？',
    ['1 米','10 米','100 米'],'B','实地水平距离为 1 × 1000 厘米，即 10 米。'),
  choice('两点间斜距为 50 米，高差为 30 米。两点的水平距离是多少？',
    ['20 米','40 米','50 米','80 米'],'B','由勾股定理，水平距离为 $\\sqrt{50^2-30^2}=40$ 米。'),
  choice('一组同学用光学水准仪开展普通水准测量。以下哪些器材直接用于安置仪器或读数？',
    ['三脚架','水准尺','光学水准仪','测深锤'],'ABC','三脚架支撑仪器，水准仪提供水平视线，通过水准尺读数。测深锤用于水深测量。'),
  choice('水准测量中，前后视距近似相等可以减弱哪些因素的影响？',
    ['视准轴不平行于水准管轴的误差','地球曲率','抄错读数','转点下沉'],'AB','相同视距使前后视线中随距离变化的系统误差接近，求差后可抵消或减弱。抄录错误和转点下沉需另行控制。'),
  judge('已知 A 点比 B 点低，从 A 到 B 的高差为正。',true,'高差按终点高程减去起点高程计算，B 点较高，结果为正。'),
  judge('在等高距相同的同一张地形图上，等高线越密，地面坡度越缓。',false,'相同高差对应的水平距离越短，坡度越陡。'),
  {type:'fill',stem:'A 点高程为 12 米，B 点高程为 15 米。从 A 到 B 的高差为 ____ 米，B 点比 A 点 ____。',options:[],
    answer:['3','高'],answer_groups:[['3','+3','三','3.0'],['高','更高']],fill_mode:'ordered',explanation:'从 A 到 B 的高差为 $15-12=+3$ 米，B 点较高。'},
  {type:'fill',stem:'表示同一水平面内点位的直角坐标，通常写为 ____ 和 ____ 两个字母（顺序不限）。',options:[],
    answer:['x','y'],answer_groups:[['x','X','ｘ'],['y','Y','ｙ']],fill_mode:'any_order',explanation:'平面直角坐标用 x、y 表示。两空可交换，不能重复使用同一个字母。'},
  written('term','什么是高程？用一句话说明。','地面点沿铅垂线到所选高程基准面的距离。','自评要点：① 指出所选基准面。② 明确沿铅垂线量取。'),
  written('term','什么是水准路线的高差闭合差？','一条水准路线上各段实测高差之和与理论高差之和的差值。','自评要点：① 实测高差需要带符号求和。② 减去理论高差总和，闭合水准路线的理论值为零。'),
  written('essay','某测站后视读数为 1.432 米，前视读数为 0.986 米。已知后视点高程为 25.000 米，求前视点高程。','高差为 +0.446 米，前视点高程为 25.446 米。','① 高差等于后视读数减去前视读数。② 把带符号高差加到已知高程上。两步和单位均正确再标记答对。','short'),
  {...written('essay','如图，从已知点 A 经转点 T 到已知点 B。两段路线等长，实测高差依次为 +0.820 米、−0.300 米。A、B 高程分别为 30.000 米、30.500 米。假设闭合差在限差内，按路线长度分配改正数，求 T 点高程并检核。','闭合差 +0.020 米，每段改正数 −0.010 米，T 点高程 30.810 米，推算 B 点高程 30.500 米。','① 实测高差和为 +0.520 米，理论高差为 +0.500 米。② 等长两段各分配 −0.010 米。③ 改正后第一段为 +0.810 米，第二段为 −0.310 米。④ 由 T 点推算 B 点，与已知高程一致。','comprehensive'),image:'水准路线'}
]

// 本机生成自有示意图，保存为私人副本时沿用题库的 PNG 格式。
export function sampleBank() {
  const canvas=document.createElement('canvas')
  canvas.width=760; canvas.height=202
  const c=canvas.getContext('2d')!
  c.fillStyle='#f8f6f0';c.fillRect(0,0,760,202)
  c.strokeStyle='#265b4b'; c.lineWidth=4
  c.beginPath();c.moveTo(90,124);c.lineTo(380,66);c.lineTo(670,96);c.stroke()
  c.textAlign='center';c.font='bold 24px Arial'
  for(const [i,x,y] of [[0,90,124],[1,380,66],[2,670,96]]){
    c.fillStyle=i===1?'#b05e2c':'#235945'
    c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill()
    c.fillText(['A','T','B'][i],x,y-20)
  }
  c.font='21px Arial'; c.fillText('+0.820 m',222,67);c.fillText('−0.300 m',534,52)
  c.fillText('30.000 m',90,171);c.fillText('30.500 m',670,145)
  return { title:sampleTitle,questions:sampleQuestions,images:{'水准路线':canvas.toDataURL('image/png')} }
}
