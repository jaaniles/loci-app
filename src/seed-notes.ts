const seedGroups = [
  { title: "Ferry landing", notes: [
    ["Last ferry", "The last ferry leaves at the second bell. Keep the ticket booth open until its wake clears the landing."],
    ["Ticket booth", "The clerk keeps an unpunched return ticket under the till. The date was written in pencil and rubbed out."],
    ["Fog bell", "Two short strikes mean wait on the landing. The tower answers with one long strike."],
    ["Lost badge", "A deckhand's brass badge was found under the ramp. Put a salt stain where the number should be."],
    ["Low tide", "At low tide the bottom stair emerges. Someone has tied a length of red cord around its rail."],
  ] },
  { title: "Signal tower", notes: [
    ["Signal flag", "Raising the square flag tells crews the landing is clear. The night watch uses the bell in fog."],
    ["Burnt fuse", "The spare fuse is longer than the holder. The electrician filed a groove in the lid to store it."],
    ["Tower key", "The caretaker keeps the tower key in a tin marked washers."],
    ["Light code", "One long flash acknowledges the fog bell. Leave a pause before the next signal."],
    ["Night watch", "The first watch signs out at the market shed. The tower log picks up the shift from there."],
  ] },
  { title: "Market sheds", notes: [
    ["Spare stall", "The fish seller has left one stall empty for the boat school fundraiser."],
    ["Bread cart", "The cart arrives early enough to block the tram gate during the morning shift."],
    ["Tin cashbox", "The merchant hides the spare key in the hollow of the scales."],
    ["Rain tarp", "The green tarp pools over the center beam. Pull its corner to drain it into the outside gutter."],
    ["Bent scales", "A thin brass shim under the foot makes the scales level. The merchant takes it home each night."],
  ] },
  { title: "Old tram yard", notes: [
    ["Brake lever", "The lever sticks one notch above release. The mechanic can tell which tram it belongs to by the grip."],
    ["Tram route", "The yard line runs behind the market and forks before the embankment."],
    ["Headlamp", "A cracked blue lens sits in a parts bin. A visitor could mistake it for a signal light."],
    ["Loose rail", "A wagon rattles at the north switch even after the rail is tightened. Check the joint below it."],
    ["Switch box", "The switch handle is stamped with the yard's original address."],
  ] },
  { title: "West embankment", notes: [
    ["Flood mark", "The high-water mark is halfway up the third stone. The pump ledger records the same afternoon."],
    ["Stone steps", "The bottom two steps are slick after rain. Leave a dry path along the wall."],
    ["Drain gate", "The gate lifts by hand when the water drops below the hinge."],
    ["White heron", "The heron hunts beside the culvert at dawn. Its route could reveal the opening in the reeds."],
    ["Rope knot", "The towline has an extra loop from the last rescue drill."],
  ] },
  { title: "Pump house", notes: [
    ["Pressure dial", "The needle drops when the old gate closes. The operator waits for it to settle before restarting."],
    ["Intake grate", "The third bar has been cut and welded back. A larger gap would catch the float."],
    ["Dry gasket", "Store the spare gasket flat between the two logbooks so it keeps its shape."],
    ["Red valve", "Turning the red valve sends water around the west gate. Mark its original position first."],
    ["Water log", "The entry for the flood gives the time in the margin beside a sketch of the embankment steps."],
  ] },
  { title: "Net loft", notes: [
    ["Mended net", "The repair uses green cord against the older brown mesh. The last stitch was left loose."],
    ["Salt crate", "The crate smells of orange peel. It was reused after the winter market."],
    ["Pine ladder", "The ladder is tucked under the hatch and reaches the beams above the hanging nets."],
    ["Fish hooks", "Five hooks are wrapped in cloth. Their owner left one tied to a line before going out."],
    ["Canvas roll", "The roll has a stitched patch the same size as the hole in the ferry awning."],
  ] },
  { title: "Dry dock", notes: [
    ["Rudder pin", "A new pin fits the older skiff. The yard foreman kept the worn pin as a pattern."],
    ["Hull rivets", "The replacement heads are flatter along the port seam."],
    ["Bilge pipe", "The pipe was shortened to clear the new bench. Check whether the hose still reaches the sump."],
    ["Block stand", "Use the shorter stand under the stern after the keel settles."],
    ["Crane hook", "The crane hook turns freely once the load comes off. The crew leave it against the wooden stop."],
  ] },
  { title: "Willow flats", notes: [
    ["Fox tracks", "The tracks turn off the towpath just before the reed bed."],
    ["Reed bed", "An open patch in the reeds shows where the current bends into the culvert."],
    ["Silt trail", "A dark streak runs from the culvert mouth toward the river after a hard rain."],
    ["Fence post", "The loose post marks the old crossing used before the embankment was built."],
    ["Hidden culvert", "The opening is visible from the flat stones only when the water drops below the flood mark."],
  ] },
  { title: "Boat school", notes: [
    ["Rowing drill", "The crew practice the first three strokes with the boat tied to the ramp."],
    ["Float vest", "A small vest has a yellow strap so students can pick it out quickly."],
    ["Lesson card", "After the first bell, have the student wait for the instructor's hand signal before launching."],
    ["Spare oar", "The short oar suits the training skiff. The spare holder near the ramp is marked with blue paint."],
    ["Launch ramp", "Leave the upper end clear for the instructor to turn the skiff around."],
  ] },
  { title: "Archive room", notes: [
    ["Shift book", "The tower and ferry records use different dates for the same overnight shift."],
    ["Faded map", "The old route crosses the flats where the fence line now turns."],
    ["Index card", "The card lists the pump records under embankment repairs."],
    ["Key ledger", "The ferry office crossed out the night key and entered a replacement on the next line."],
    ["Wax stamp", "The stamp leaves a small nick in the edge of the harbor seal."],
  ] },
  { title: "East breakwater", notes: [
    ["Tide chart", "The narrow passage clears as the tide turns. Give the boat two minutes to reach the landing."],
    ["Wind sock", "The sock is visible from the outer steps and signals when the boats should stay inside."],
    ["Beacon cap", "The cap came loose in a storm. A temporary weight holds it down until the crew returns."],
    ["Mooring ring", "The third ring sits lower in the stone and holds the training boat when the landing fills."],
    ["Seal pup", "The pup rests above the waterline beside the last two mooring rings."],
  ] },
];

export const boardTitles = seedGroups.map(group => group.title);

// The board and slot indices match saved placements and fixture links.
export const seedNotes: StoredNote[] = seedGroups.flatMap(({ notes }, board) =>
  notes.map(([title, body], slot) => ({ id: `${board}-${slot}`, markdown: `# ${title}\n\n${body}\n` })),
);

export const seedNoteThreads: NoteThread[] = [
  { fromId: "0-0", toId: "0-1" }, // Last ferry to Ticket booth
  { fromId: "1-2", toId: "1-3" }, // Tower key to Light code
  { fromId: "7-0", toId: "7-1" }, // Rudder pin to Hull rivets
  { fromId: "8-1", toId: "8-4" }, // Reed bed to Hidden culvert
  { fromId: "0-2", toId: "1-0" }, // Fog bell to Signal flag
  { fromId: "2-1", toId: "3-1" }, // Bread cart to Tram route
  { fromId: "4-0", toId: "5-4" }, // Flood mark to Water log
];
