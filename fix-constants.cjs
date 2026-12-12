const fs=require('fs');
let t=fs.readFileSync('server/src/constants/index.js','utf8');
const old=`  ORGANIZATION_DELETED: 'ORGANIZATION_DELETED',
});`;
if(!t.includes(old)){ console.log('MISS'); process.exit(1); }
t=t.replace(old,`  ORGANIZATION_DELETED: 'ORGANIZATION_DELETED',
  USER_DELETED: 'USER_DELETED',
});`);
fs.writeFileSync('server/src/constants/index.js',t,'utf8');
console.log('ok');
