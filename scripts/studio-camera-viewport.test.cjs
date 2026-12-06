const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');

for(const file of ['studio.html','studio2.html'].filter(f=>fs.existsSync(path.join(__dirname,'..',f)))){
    test(file+': hiding Camera during resize preserves its drawing buffer and reopening restores the pose',()=>{
        const html=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
        const source=html.slice(html.indexOf('const AZ='),html.indexOf('</script>',html.indexOf('const AZ=')));
        const sizes=[],listeners={},canvas={clientWidth:288,clientHeight:200},camera={aspect:1.44,updateProjectionMatrix(){}};
        let renders=0;
        const renderer={setSize:(...args)=>sizes.push(args),render:()=>renders++};
        const c=vm.createContext({THREE:{Plane:class{},Vector3:class{}},window:{addEventListener:(name,fn)=>listeners[name]=fn},canvasMock:canvas,cameraMock:camera,rendererMock:renderer});
        vm.runInContext(source,c);vm.runInContext('canv=canvasMock;cam=cameraMock;ren=rendererMock;',c);
        canvas.clientWidth=0;canvas.clientHeight=0;listeners.resize();
        assert.deepEqual(sizes,[]);assert.equal(camera.aspect,1.44);assert.equal(renders,0);
        canvas.clientWidth=340;canvas.clientHeight=200;c.resizeCameraViewport();
        assert.deepEqual(sizes,[[340,200,false]]);assert.equal(camera.aspect,1.7);assert.equal(renders,1);
        canvas.clientWidth=0;canvas.clientHeight=0;listeners.resize();
        assert.equal(sizes.length,1);assert.equal(camera.aspect,1.7);
        canvas.clientWidth=280;canvas.clientHeight=200;listeners.resize();
        assert.deepEqual(sizes[1],[280,200,false]);assert.equal(camera.aspect,1.4);
    });
}
