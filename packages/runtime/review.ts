export function dependencyOrder<
  Group extends { id: string; dependsOn: string[] },
>(file: { groups: Group[] }, reject: (code: string, message: string) => never) {
  const map = new Map(
    file.groups.map((group, position) => [group.id, { group, position }]),
  );
  if (map.size !== file.groups.length)
    reject("CHANGE_GROUP", "变更组 ID 重复。");
  return (selected: string[]) => {
    const roots = Array.from(new Set(selected), (id) => {
      const entry = map.get(id);
      if (!entry) reject("CHANGE_SELECTION", "找不到选中的变更组。");
      return entry;
    }).sort((a, b) => a.position - b.position);
    const visiting = new Set<string>();
    const added = new Set<string>();
    const groups: Group[] = [];
    for (const { group } of roots) {
      if (added.has(group.id)) continue;
      const stack = [{ group, dependencyIndex: 0 }];
      visiting.add(group.id);
      while (stack.length) {
        const frame = stack.at(-1)!;
        const dependency = frame.group.dependsOn[frame.dependencyIndex++];
        if (dependency === undefined) {
          stack.pop();
          visiting.delete(frame.group.id);
          added.add(frame.group.id);
          groups.push(frame.group);
          continue;
        }
        if (added.has(dependency)) continue;
        if (visiting.has(dependency))
          reject("CHANGE_DEPENDENCY", "变更组的依赖不能成环。");
        const entry = map.get(dependency);
        if (!entry) reject("CHANGE_DEPENDENCY", "缺少依赖的变更组。");
        visiting.add(dependency);
        stack.push({ group: entry.group, dependencyIndex: 0 });
      }
    }
    return groups;
  };
}
