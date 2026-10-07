importScripts('./lighting3d.js');
self.onmessage = (event) => {
  const solver = self.CubDep.lighting3d.createField(event.data.input);
  let result;
  do { result = solver.next(); } while (!result.done);
  self.postMessage({field:result.value,origin:event.data.origin}, [result.value.data.buffer]);
};
