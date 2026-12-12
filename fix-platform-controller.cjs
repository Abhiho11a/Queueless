const fs=require('fs');
let t=fs.readFileSync('server/src/controllers/platform.controller.js','utf8');

const old = `const deleteOrganization = async (req, res, next) => {
  try {
    const data = await platformService.deleteOrganization(req.params.id, { _id: req.user.id });
    return ApiResponse.success(res, 200, 'Organization deleted', data);
  } catch (err) {
    return next(err);
  }
};`;
if(!t.includes(old)){ console.log('MISS'); process.exit(1); }
t=t.replace(old, old + `

const deleteUser = async (req, res, next) => {
  try {
    const data = await platformService.deleteUser(req.params.id, { _id: req.user.id });
    return ApiResponse.success(res, 200, 'User deleted', data);
  } catch (err) {
    return next(err);
  }
};`);

const oldExp = `module.exports = {
  overview,
  listOrganizations,
  getOrganization,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUser,
  listAudits,
  deleteOrganization,
};`;
const newExp = `module.exports = {
  overview,
  listOrganizations,
  getOrganization,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUser,
  listAudits,
  deleteOrganization,
  deleteUser,
};`;
if(!t.includes(oldExp)){ console.log('MISS EXP'); process.exit(1); }
t=t.replace(oldExp,newExp);
fs.writeFileSync('server/src/controllers/platform.controller.js',t,'utf8');
console.log('ok');
