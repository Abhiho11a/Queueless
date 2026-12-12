const fs=require("fs");
let t=fs.readFileSync("server/src/services/hierarchy.service.js","utf8");

// Add QueueEntry import after line 6 (after OrganizationMembership)
const oldImport = `const OrganizationMembership = require("../models/OrganizationMembership");\nconst { AppError } = require("../utils/apiResponse");`;
const newImport = `const OrganizationMembership = require("../models/OrganizationMembership");
const { QueueEntry, QUEUE_ENTRY_STATUS } = require("../models/QueueEntry");\nconst { AppError } = require("../utils/apiResponse");`;
if(!t.includes(oldImport)){ console.log("MISS oldImport"); process.exit(1); }
t=t.replace(oldImport,newImport);

// Remove the local require inside deleteCounter
const oldDeleteCounter = `const QueueEntry = require("../models/QueueEntry");
  const activeCount = await QueueEntry.countDocuments({`;
const newDeleteCounter = `const activeCount = await QueueEntry.countDocuments({`;
if(!t.includes(oldDeleteCounter)){ console.log("MISS oldDeleteCounter"); process.exit(1); }
t=t.replace(oldDeleteCounter,newDeleteCounter);

fs.writeFileSync("server/src/services/hierarchy.service.js",t,"utf8");
console.log("ok");
