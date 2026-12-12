const fs=require('fs');
let t=fs.readFileSync('server/src/routes/superAdmin.routes.js','utf8');

t=t.replace(
`  deleteOrganization,
} = require('../controllers/platform.controller');`,
`  deleteOrganization,
  deleteUser,
} = require('../controllers/platform.controller');`
);

t=t.replace(
`router.get('/users/:id', authenticate, requirePlatformAdmin, getUser);`,
`router.get('/users/:id', authenticate, requirePlatformAdmin, getUser);
router.delete('/users/:id', authenticate, requirePlatformAdmin, strictLimiter, deleteUser);`
);
fs.writeFileSync('server/src/routes/superAdmin.routes.js',t,'utf8');
console.log('ok');
