// Retirar únicamente los cinco archivos que pertenecían al panel anterior.
// No se eliminan los permisos almacenados, las firmas ni otros archivos.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const archivos=[
 'public/firmas-referencia.html',
 'public/firmas-referencia.js',
 'public/css/firmas-referencia.css',
 'src/controllers/firmaController.js',
 'src/routes/firmas.js'
];
for(const archivo of archivos){
 const p=path.join(root,archivo);
 if(fs.existsSync(p)){fs.rmSync(p,{force:true});console.log('Retirado:',archivo);}
}
console.log('Panel de firmas retirado. Las referencias permanecen en PostgreSQL.');
