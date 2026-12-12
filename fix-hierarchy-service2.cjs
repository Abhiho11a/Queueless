const fs=require("fs");
let t=fs.readFileSync("server/src/services/hierarchy.service.js","utf8");

// Add QueueEntry import after OrganizationMembership
const old = "const OrganizationMembership = require(\"../models/OrganizationMembership\");";
const nu = `const OrganizationMembership = require("../models/OrganizationMembership");
const { QueueEntry, QUEUE_ENTRY_STATUS } = require("../models/QueueEntry");`;
if(!t.includes(old)){ console.log("MISS"); process.exit(1); }
t=t.replace(old,nu);

// Remove the local require inside deleteCounter
const old2 = `const QueueEntry = require("../models/QueueEntry");
  const activeCount = await QueueEntry.countDocuments({`;
const new2 = `const activeCount = await QueueEntry.countDocuments({`;
if(!t.includes(old2)){ console.log("MISS old2"); process.exit(1); }
t=t.replace(old2,new2);

fs.writeFileSync("server/src/services/hierarchy.service.js",t,"utf8");
console.log("ok");
