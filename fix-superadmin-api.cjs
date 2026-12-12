const fs=require('fs');
let t=fs.readFileSync('client/src/api/superAdmin.api.js','utf8');
const old=`  // Platform users
  listUsers: (params) => api.get('/super-admin/users', { params }),
  getUser: (id) => api.get(\`/super-admin/users/${id}\`),`;
if(!t.includes(old)){ console.log('MISS'); process.exit(1); }
t=t.replace(old,`  // Platform users
  listUsers: (params) => api.get('/super-admin/users', { params }),
  getUser: (id) => api.get(\`/super-admin/users/${id}\`),
  deleteUser: (id) => api.delete(\`/super-admin/users/${id}\`),`);
fs.writeFileSync('client/src/api/superAdmin.api.js',t,'utf8');
console.log('ok');
