import { reorderIds, sortProjectsByOrder } from './projectOrder'

const projects = [
  { id: 'a', name: 'A' },
  { id: 'b', name: 'B' },
  { id: 'c', name: 'C' },
]

if (sortProjectsByOrder(projects, ['c', 'a']).map((p) => p.id).join() !== 'c,a,b') {
  throw new Error('sortProjectsByOrder')
}
if (reorderIds(['a', 'b', 'c'], 'a', 'c', 'after').join() !== 'b,c,a') {
  throw new Error('reorderIds after')
}
if (reorderIds(['a', 'b', 'c'], 'c', 'a', 'before').join() !== 'c,a,b') {
  throw new Error('reorderIds before')
}

console.log('projectOrder.test ok')