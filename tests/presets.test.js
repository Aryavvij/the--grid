const GRID = require('path').resolve(__dirname, '..');
const P=require(GRID + '/js/fuel/presets.js');
const eq=(n,a,b)=>{const ok=JSON.stringify(a)===JSON.stringify(b);console.log(ok?'ok':'FAIL',n,ok?'':JSON.stringify(a)+' != '+JSON.stringify(b));if(!ok)process.exitCode=1};
const p=P.parseQuickLog;
eq('S1',p('S1'),{code:'S1',qty:1,slot:null});
eq('2x S1',p('2x S1'),{code:'S1',qty:2,slot:null});
eq('s1 x2',p('s1 x2'),{code:'S1',qty:2,slot:null});
eq('S1 dinner',p('S1 dinner'),{code:'S1',qty:1,slot:'dinner'});
eq('dinner 2x s1',p('dinner 2x s1'),{code:'S1',qty:2,slot:'dinner'});
eq('1.5x B1 breakfast',p('1.5x B1 breakfast'),{code:'B1',qty:1.5,slot:'breakfast'});
eq('2 x S1',p('2 x S1'),{code:'S1',qty:2,slot:null});
eq('padded',p('  s1  '),{code:'S1',qty:1,slot:null});
eq('SHAKE',p('shake'),{code:'SHAKE',qty:1,slot:null});
eq('empty',p(''),null);
eq('only qty',p('2x'),null);
eq('too many',p('50x S1'),null);
eq('zero',p('0x S1'),null);
eq('garbage',p('s1 !!'),null);
eq('two codes',p('s1 s2'),null);
const presets=[{code:'S1',name:'Protein Bar'},{code:'S2',name:'Greek Yogurt'},{code:'SHAKE',name:'Post-workout Shake'},{code:'B1',name:'Oats'}];
eq('suggest s',P.suggest('s',presets).map(x=>x.code),['S1','S2','SHAKE']);
eq('suggest 2x s1',P.suggest('2x s1',presets).map(x=>x.code),['S1']);
eq('suggest name',P.suggest('oat',presets).map(x=>x.code),['B1']);
eq('scale',P.scale({calories:210,protein:20,carbs:22,fat:7},2),{calories:420,protein:40,carbs:44,fat:14});
eq('slot 8am',P.slotByHour(8),'breakfast'); eq('slot 22',P.slotByHour(22),'snack');

// several entries in one line
eq('split commas',P.splitQuickLog('B1, 2x L1 dinner;S2'),['B1','2x L1 dinner','S2']);
eq('split single',P.splitQuickLog('s1'),['s1']);
eq('split blanks',P.splitQuickLog(' , ,'),[]);

// auto code for a meal typed without one
eq('code from initials',P.autoCode('Chicken Rice Bowl',new Set()),'CRB');
eq('code from one word',P.autoCode('Oats',new Set()),'OATS');
eq('code made unique',P.autoCode('Oats',new Set(['OATS','OATS2'])),'OATS3');
eq('code with symbols',P.autoCode('Mum\'s dal & rice!',new Set()),'MDR');
eq('code for empty name',P.autoCode('',new Set()),'MEAL');
eq('code never over 12 chars',P.autoCode('a b c d e f g h i j k l m n',new Set()).length<=10,true);

// rows pasted from a spreadsheet / typed as comma lines
const row=(o)=>({code:'',name:'',calories:'',protein:'',carbs:'',fat:'',slot:'',...o});
eq('paste with code + header skipped',P.parseMealRows('Code\tName\tCalories\tProtein\tCarbs\tFat\tMeal\nB1\tOats & Whey\t410\t32\t48\t9\tbreakfast'),[row({code:'B1',name:'Oats & Whey',calories:'410',protein:'32',carbs:'48',fat:'9',slot:'breakfast'})]);
eq('paste without a code',P.parseMealRows('Chicken Rice Bowl\t620\t48\t70\t14\tlunch'),[row({name:'Chicken Rice Bowl',calories:'620',protein:'48',carbs:'70',fat:'14',slot:'lunch'})]);
eq('one-word name without a code',P.parseMealRows('Oats\t410\t30\t45\t8'),[row({name:'Oats',calories:'410',protein:'30',carbs:'45',fat:'8'})]);
eq('name only, trailing tabs',P.parseMealRows('Fruit Bowl\t\t\t\t\t'),[row({name:'Fruit Bowl'})]);
eq('comma line with units',P.parseMealRows('s9, Protein Bar, 210 kcal, 20g, 22, 7, snack'),[row({code:'S9',name:'Protein Bar',calories:'210',protein:'20',carbs:'22',fat:'7',slot:'snack'})]);
eq('meal letters',P.parseMealRows('D1\tPaneer Wrap\t540\t28\t52\t24\td')[0].slot,'dinner');
eq('unknown meal word ignored',P.parseMealRows('D1\tPaneer Wrap\t540\t28\t52\t24\tbrunch')[0].slot,'');
eq('blank lines and windows newlines',P.parseMealRows('\r\nS1\tBar\t210\r\n\r\nS2\tYogurt\t180\r\n').map(r=>r.code),['S1','S2']);
eq('empty paste',P.parseMealRows(''),[]);
