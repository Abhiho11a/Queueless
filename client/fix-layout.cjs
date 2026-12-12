const fs=require('fs');
let t=fs.readFileSync('src/components/layout/OrganizationAdminLayout.jsx','utf8');
t=t.replace(
`      {/* Main content area */}
      <main
        className={\`min-h-screen min-w-0 bg-bg-primary transition-[margin] duration-200 \${collapsed ? 'md:ml-[76px]' : 'md:ml-64'}\`}
      >
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          {children || <Outlet />}
        </div>
      </main>`,
`      {/* Main content area */}
      <main
        className={\`min-w-0 bg-bg-primary transition-[margin] duration-200 \${collapsed ? 'md:ml-[76px]' : 'md:ml-64'}\`}
      >
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          {children || <Outlet />}
        </div>
      </main>`
);
fs.writeFileSync('src/components/layout/OrganizationAdminLayout.jsx',t,'utf8');
console.log('ok');
