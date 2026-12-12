const fs=require('fs');
const p='client/src/api/superAdmin.api.js';
let t=fs.readFileSync(p,'utf8');
if (t.includes("deleteUser: (id) => api.delete(`/super-admin/users/${id}`),")) {
  console.log('already');
} else {
  const old = "  getUser: (id) => api.get(`/super-admin/users/${id}`),";
  if(!t.includes(old)){ console.log('MISS'); process.exit(1); }
  t=t.replace(old, old + "\n  deleteUser: (id) => api.delete(`/super-admin/users/${id}`),");
  fs.writeFileSync(p,t,'utf8');
  console.log('ok');
}
