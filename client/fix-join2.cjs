const fs=require('fs');
let t=fs.readFileSync('src/pages/customer/RapidJoinPage.jsx','utf8');
t=t.replaceAll('className="w-full w-full bg-white','className="w-full bg-white');
t=t.replaceAll('A�','·');
fs.writeFileSync('src/pages/customer/RapidJoinPage.jsx',t,'utf8');
console.log('ok');
