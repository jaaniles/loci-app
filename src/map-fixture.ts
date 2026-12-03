const fixtureSlots = [
  { x: 78, y: 88 }, { x: 256, y: 103 }, { x: 423, y: 146 },
  { x: 160, y: 226 }, { x: 357, y: 268 },
];

function fixtureNotePlacement(id: string): NotePlacement {
  const [regionId, slot] = id.split("-");
  return { ...fixtureSlots[Number(slot)], regionId };
}

function makeMapFixture(boardTitles: string[], storedNotes: StoredNote[]): MapFixture {
  const regions: MapRegion[] = [];
  const notes: MapNote[] = [];
  const saved = new Map(storedNotes.map(note => [note.id, note.markdown]));
  const centers = [
    [-402, 0], [402, 0], [0, -328], [0, 328],
    [-590, -448], [590, -448], [-590, 448], [590, 448],
    [-1206, -224], [1206, -224], [-1206, 224], [1206, 224],
  ];

  for (const [index, title] of boardTitles.entries()) {
    const [x, y] = centers[index];
    const region: MapRegion = {
      id: String(index),
      title,
      tint: (index + Math.floor(index / 2)) % 2 === 0 ? "cool" : "warm",
      x: x - regionWidth / 2,
      y: y - regionHeight / 2,
    };
    regions.push(region);
    for (const [slot, offset] of fixtureSlots.entries()) {
      const id = `${region.id}-${slot}`;
      const body = saved.get(id);
      if (body === undefined) continue;
      notes.push({
        id, title: markdownTitle(body), body, face: mapNoteFace(body, true),
        position: { x: region.x + offset.x, y: region.y + offset.y },
        region,
      });
    }
  }

  const islandLinks = [[0, 2], [3, 7], [4, 9]].flatMap(([from, to]) =>
    regions[from] && regions[to] ? [{ from: regions[from], to: regions[to] }] : []);
  return { regions, notes, links: [], islandLinks };
}
