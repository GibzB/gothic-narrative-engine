// Complete Gothic Horror Story - The Haunted Manor
const DEMO_STORY = {
  // ===== ACT I: ARRIVAL =====
  start: {
    id: "start",
    title: "The Haunted Manor",
    description: "The iron gates creak ominously as you push them open. Before you stands Blackwood Manor, its dark silhouette piercing the moonlit sky. A cold wind carries the faint whisper of your name...\n\nYou have inherited this estate from a distant relative you never knew existed. The letter spoke of \"family secrets\" and \"ancient curses.\" Now, standing before the crumbling mansion, you wonder if you should have come alone.\n\nThe front door stands slightly ajar, revealing only darkness within. To your left, an overgrown garden path disappears into the fog. To your right, you notice a light flickering in what appears to be a carriage house.",
    choices: [
      { id: "enter_house", text: "Push open the door and enter the manor", consequence: "foyer" },
      { id: "garden", text: "Explore the overgrown garden", consequence: "garden" },
      { id: "carriage", text: "Investigate the flickering light", consequence: "carriage" }
    ],
    is_ending: false
  },
  
  // ===== GARDEN PATH =====
  garden: {
    id: "garden",
    title: "The Overgrown Garden",
    description: "You push through tangled vines and thorny bushes. The garden is a maze of dead hedges and cracked statues. In the center stands a fountain, bone-dry, with a statue of a weeping angel.\n\nSomething glints at the base of the fountain. As you approach, you realize it's a silver locket. Inside is a photograph of a beautiful woman and a lock of dark hair. The inscription reads: \"E.B. - Forever in my heart.\"\n\nSuddenly, you hear a child's laughter from deeper in the garden. It's impossible - there shouldn't be anyone here...",
    choices: [
      { id: "take_locket", text: "Take the silver locket", consequence: "garden_locket", gives_item: "silver_locket" },
      { id: "follow_laughter", text: "Follow the child's laughter (requires locket)", consequence: "maze", requires_item: "silver_locket" },
      { id: "return_house", text: "This feels wrong - return to the manor", consequence: "foyer" }
    ],
    is_ending: false
  },
  garden_locket: {
    id: "garden_locket",
    title: "The Locket's Secret",
    description: "The locket is cold in your hand, unnaturally so. As you hold it, you feel a presence - something watching from the shadows. The woman in the photograph... there's something familiar about her eyes.\n\nThe child's laughter echoes again, closer now. You notice the locket is warm where the photograph touches your skin, as if the woman's spirit still lingers.\n\nDead hedges form a maze ahead. The laughter seems to come from within.",
    choices: [
      { id: "follow_laughter", text: "Follow the laughter into the maze", consequence: "maze" },
      { id: "return_house", text: "Return to the manor entrance", consequence: "foyer" }
    ],
    is_ending: false
  },
  maze: {
    id: "maze",
    title: "The Hedge Maze",
    description: "The maze seems to shift around you. Paths that were open moments ago now end in walls of thorns. The child's laughter leads you deeper, always just around the next corner.\n\nYou find yourself in a clearing. In the center stands a small gravestone, weathered by time. The inscription reads: \"Emily Blackwood - Beloved Daughter - Born 1885, Died 1892\"\n\nA ghostly figure appears - a young girl in a white dress. Her eyes are hollow, filled with eternal sorrow. She reaches toward you, and you feel the locket grow hot against your chest.",
    choices: [
      { id: "show_locket", text: "Show her the locket", consequence: "emily_reveal", requires_item: "silver_locket" },
      { id: "run_maze", text: "Run from the ghost", consequence: "foyer", stat_change: { sanity: -15, courage: -10 } },
      { id: "speak_emily", text: "Ask her what she wants", consequence: "emily_speak" }
    ],
    is_ending: false
  },
  emily_reveal: {
    id: "emily_reveal",
    title: "Emily's Story",
    description: "The ghost girl's eyes widen as she sees the locket. A tear of blood runs down her cheek.\n\n\"Mama,\" she whispers. \"You found Mama's locket. She gave it to me before... before the bad man came.\"\n\nEmily's form becomes more solid. She tells you of her mother, Eleanor Blackwood, and the man who tore their family apart - Lord Edmund Blackwood, her father. He had become obsessed with dark rituals, seeking immortality.\n\n\"He trapped Mama in the cellar. He said she would be the vessel. I tried to stop him, but... he locked me in the garden. I died here, alone. Please, you must free Mama. You must break the ritual.\"\n\nShe points toward the manor. \"The key is in the carriage house. The cellar door is hidden under the stairs. Please... end this.\"",
    choices: [
      { id: "promise_help", text: "Promise to help her", consequence: "foyer", flag: "promised_emily", stat_change: { knowledge: 20, courage: 10 } },
      { id: "ask_more", text: "Ask about the ritual", consequence: "ritual_info", flag: "knows_ritual" }
    ],
    is_ending: false
  },
  emily_speak: {
    id: "emily_speak",
    title: "The Child's Plea",
    description: "The ghostly child tilts her head, studying you with hollow eyes.\n\n\"You came to the house,\" she says. \"The house called you here. The blood calls to blood.\"\n\nHer words send a chill down your spine. What does she mean?\n\n\"I cannot leave until Mama is free. The bad man keeps her trapped below. He seeks to live forever, but the ritual needs blood - Blackwood blood. That's why he called you here.\"\n\nShe reaches out, her hand passing through your arm with an icy touch.\n\n\"You must choose. Help us... or become part of the ritual yourself. The cellar holds the answers. The carriage house holds the key.\"",
    choices: [
      { id: "promise_help", text: "Promise to help free her mother", consequence: "foyer", flag: "promised_emily", stat_change: { knowledge: 15 } },
      { id: "flee_ghost", text: "Flee back to the manor", consequence: "foyer", stat_change: { sanity: -20 } }
    ],
    is_ending: false
  },
  ritual_info: {
    id: "ritual_info",
    title: "The Dark Ritual",
    description: "Emily's ghostly form flickers as she speaks.\n\n\"Papa found an old book in the library. It spoke of a ritual to bind a soul forever. He needed three things: a vessel - that's Mama, trapped in the cellar; an anchor - that's the manor itself; and blood - Blackwood blood.\n\n\"He called you here because you share our blood. You're the final piece. If the ritual is completed under the blood moon, he will live forever, trapped in Mama's body.\"\n\nShe shows you a vision: the cellar, lit by candles, with a woman in white floating in the center of a ritual circle.\n\n\"To break it, you must either destroy the circle or... complete it differently. Free Mama's soul instead of binding it. You'll need the journal from the carriage house - it has the counter-ritual.\"\n\nThe blood moon rises tomorrow night.",
    choices: [
      { id: "go_carriage", text: "Go to the carriage house for the journal", consequence: "carriage", flag: "knows_counter_ritual", stat_change: { knowledge: 25 } },
      { id: "go_foyer", text: "Return to the manor", consequence: "foyer" }
    ],
    is_ending: false
  },
  
  // ===== CARRIAGE HOUSE PATH =====
  carriage: {
    id: "carriage",
    title: "The Carriage House",
    description: "The carriage house door is weathered but unlocked. Inside, a single candle burns on a desk covered in papers. Someone has been here recently - or perhaps, something keeps the candle lit.\n\nYou examine the papers - they're journal entries in an elegant but increasingly frantic hand. The last entry reads:\n\n\"The blood moon approaches. I must complete the ritual before it is too late. Eleanor fights me, even in her trapped state. The child knows too much. I have sealed the garden. When the heir arrives, all will be ready.\"\n\nAn ornate brass key lies next to the candle, and beside it, a leather-bound book marked \"Rituals of Binding.\"",
    choices: [
      { id: "take_key", text: "Take the brass key", consequence: "carriage_key", gives_item: "cellar_key" },
      { id: "take_journal", text: "Take the ritual book", consequence: "carriage_journal", gives_item: "ritual_book" },
      { id: "take_both", text: "Take both items", consequence: "carriage_both", gives_item: "cellar_key,ritual_book" },
      { id: "read_entries", text: "Read more journal entries", consequence: "journal_entries" }
    ],
    is_ending: false
  },
  carriage_key: {
    id: "carriage_key",
    title: "The Brass Key",
    description: "The key is heavy in your hand, intricately carved with symbols you don't recognize. As you pick it up, the candle flickers violently, as if something objects to your theft.\n\nThe journal entries mention a cellar beneath the manor, hidden behind a door under the grand staircase. This key must open it.\n\nYou sense a presence watching you from the shadows of the carriage house. Time to leave.",
    choices: [
      { id: "take_journal", text: "Also take the ritual book", consequence: "carriage_both", gives_item: "ritual_book" },
      { id: "return_manor", text: "Return to the manor", consequence: "foyer" }
    ],
    is_ending: false
  },
  carriage_journal: {
    id: "carriage_journal",
    title: "The Ritual Book",
    description: "The leather-bound book falls open to a marked page. The text describes a ritual of binding - how to trap a soul and prevent it from passing on. But opposite it, in different handwriting, is a counter-ritual: \"To Release the Bound Soul.\"\n\nThe counter-ritual requires:\n- A blood offering from the one who seeks to free\n- The true name of the bound soul\n- A silver object touched by the bound soul in life\n\nA note is tucked into the page: \"Eleanor's true name is Eleanor Marie Blackwood. Her silver locket is buried with our daughter.\"",
    choices: [
      { id: "take_key", text: "Also take the brass key", consequence: "carriage_both", gives_item: "cellar_key" },
      { id: "return_manor", text: "Return to the manor with the book", consequence: "foyer", stat_change: { knowledge: 20 } }
    ],
    is_ending: false
  },
  carriage_both: {
    id: "carriage_both",
    title: "Armed with Knowledge",
    description: "With both the key and the ritual book in your possession, you feel slightly more prepared for whatever awaits in the manor. The candle suddenly extinguishes, plunging you into darkness.\n\nIn the brief moment before your eyes adjust, you hear a whisper: \"The heir comes... the ritual begins...\"\n\nThe candle relights on its own. You should leave. Now.",
    choices: [
      { id: "return_manor", text: "Return to the manor", consequence: "foyer", stat_change: { knowledge: 15 } }
    ],
    is_ending: false
  },
  journal_entries: {
    id: "journal_entries",
    title: "Lord Blackwood's Journal",
    description: "You read through the earlier entries, piecing together the tragic history:\n\n\"October 3rd, 1889 - I have found it. The Ritual of Binding. I shall live forever, and Eleanor will remain by my side for eternity.\n\nOctober 15th - Eleanor discovered my plans. She wept, begged me to stop. I had no choice but to begin the ritual early.\n\nOctober 31st - The child saw everything. I sealed her in the garden. She will perish in the cold, but it matters not. I have what I need.\n\nNovember 1st - The ritual is incomplete. I need Blackwood blood to seal it. I have sent for my brother's descendants. One will come. One will complete what I have begun.\"\n\nThe final entry is dated yesterday. The handwriting is the same, but the paper is new:\n\"The blood moon rises tomorrow. The heir is here. At last.\"",
    choices: [
      { id: "take_both_now", text: "Take the key and book, then leave", consequence: "carriage_both", gives_item: "cellar_key,ritual_book" },
      { id: "flee_carriage", text: "This is too much - flee to the manor", consequence: "foyer", stat_change: { sanity: -10, knowledge: 10 } }
    ],
    is_ending: false
  },
  
  // ===== FOYER - CENTRAL HUB =====
  foyer: {
    id: "foyer",
    title: "The Grand Foyer",
    description: "The door swings shut behind you with a thunderous boom. You are plunged into darkness, save for moonlight filtering through broken windows.\n\nThe foyer is grand but decayed. A sweeping staircase leads up into shadow. Dust covers everything, yet you notice footprints in the dust - they lead toward a door under the stairs, and they look fresh.\n\nA portrait on the wall catches your attention. The painted eyes seem to follow your movements. In the frame, you read: \"Lord Edmund Blackwood - 1889\"\n\nThe door under the stairs has an ornate lock.",
    choices: [
      { id: "upstairs", text: "Ascend the grand staircase", consequence: "upstairs" },
      { id: "cellar_door", text: "Try the door under the stairs (requires cellar key)", consequence: "cellar_locked", requires_item: "cellar_key" },
      { id: "examine_portrait", text: "Examine the portrait more closely", consequence: "portrait" }
    ],
    is_ending: false
  },
  cellar_locked: {
    id: "cellar_locked",
    title: "The Locked Door",
    description: "You approach the door under the stairs. It's locked tight with an ancient mechanism. The brass key you found might fit...\n\nThe wood is cold to the touch, and you can hear... something... from below. A low humming sound, like a voice chanting in a language you don't understand.\n\nThe keyhole is ornate, matching the pattern on your key.",
    choices: [
      { id: "use_key", text: "Use the cellar key", consequence: "cellar", requires_item: "cellar_key" },
      { id: "force_door", text: "Try to force the door", consequence: "foyer", stat_change: { sanity: -5, courage: 5 } },
      { id: "look_elsewhere", text: "Look elsewhere for now", consequence: "foyer" }
    ],
    is_ending: false
  },
  portrait: {
    id: "portrait",
    title: "The Watcher in the Frame",
    description: "As you approach the portrait, Lord Blackwood's eyes seem to glow with malevolent intelligence. The painting is incredibly detailed - you can see every strand of his dark hair, the cold calculation in his eyes.\n\nBehind the frame, you notice something. The wall is slightly indented, as if there's a hidden compartment. But you can't see how to open it.\n\nSuddenly, the painted lips move. The portrait speaks:\n\n\"The heir returns. Blood calls to blood. You cannot stop what has already begun. The ritual will be completed. You will be the final sacrifice.\"\n\nThe portrait returns to normal, but you feel a presence watching you.",
    choices: [
      { id: "search_compartment", text: "Search for the hidden compartment", consequence: "hidden_safe", stat_change: { courage: 10 } },
      { id: "retreat_portrait", text: "Step back from the portrait", consequence: "foyer", stat_change: { sanity: -10 } }
    ],
    is_ending: false
  },
  hidden_safe: {
    id: "hidden_safe",
    title: "The Hidden Safe",
    description: "Your fingers find a hidden switch in the frame. A panel slides open, revealing a small safe. Inside, you find:\n\n1. A photograph of a family - Lord Blackwood, a beautiful woman, and a young girl. Written on the back: \"My family, before the darkness.\"\n\n2. A letter, yellowed with age: \"Edmund, I know what you plan. I have hidden the counter-ritual in the carriage house. If you read this, you have a chance to stop him. God help you. - Marcus Blackwood\"\n\n3. A silver dagger, sharp and ornate.",
    choices: [
      { id: "take_dagger", text: "Take the silver dagger", consequence: "foyer_dagger", gives_item: "silver_dagger" },
      { id: "take_all", text: "Take everything", consequence: "foyer_all", gives_item: "silver_dagger,family_photo" }
    ],
    is_ending: false
  },
  foyer_dagger: {
    id: "foyer_dagger",
    title: "Armed",
    description: "The silver dagger feels right in your hand. It's inscribed with Latin words: \"Protegere et Liberare\" - To Protect and To Free.\n\nPerhaps this will be useful against whatever awaits in the cellar.\n\nThe portrait's eyes continue to follow you, but it speaks no more.",
    choices: [
      { id: "upstairs", text: "Explore upstairs", consequence: "upstairs" },
      { id: "cellar_door", text: "Try the cellar door", consequence: "cellar_locked" },
      { id: "return_garden", text: "Go to the garden", consequence: "garden" }
    ],
    is_ending: false
  },
  foyer_all: {
    id: "foyer_all",
    title: "The Full Story",
    description: "With all items in hand, you have a clearer picture. Marcus Blackwood opposed his brother Edmund. He left instructions to stop the ritual. But Marcus is long dead, and now you are the last heir.\n\nThe photograph shows a family before tragedy. The woman - Eleanor - has the same eyes as the woman in the locket. The child must be Emily.\n\nEdmund destroyed his own family in pursuit of immortality. Now you have the chance - or the curse - to end it.",
    choices: [
      { id: "upstairs", text: "Search upstairs for more answers", consequence: "upstairs" },
      { id: "cellar_door", text: "Descend to the cellar", consequence: "cellar_locked" }
    ],
    is_ending: false,
    stat_change: { knowledge: 10 }
  },
  
  // ===== UPSTAIRS =====
  upstairs: {
    id: "upstairs",
    title: "The Upper Corridor",
    description: "The stairs groan under your weight. At the top, a long corridor stretches into darkness. Several doors line the hallway, most closed tight.\n\nOne door at the far end stands open, revealing a child's nursery. You can hear a music box playing a haunting melody from within.\n\nAnother door is slightly ajar, and you catch the scent of dried flowers and old perfume - a woman's room.\n\nAt the end of the hall, you see what appears to be a library, its doors firmly closed.",
    choices: [
      { id: "nursery", text: "Enter the nursery", consequence: "nursery" },
      { id: "bedroom", text: "Open the perfumed door", consequence: "bedroom" },
      { id: "library", text: "Try the library doors", consequence: "library_locked" }
    ],
    is_ending: false
  },
  nursery: {
    id: "nursery",
    title: "Emily's Nursery",
    description: "The nursery is frozen in time. Dusty toys line the shelves. A music box on a small table plays the haunting melody - a twisted version of a lullaby.\n\nAs you enter, the music box stops. In the mirror above the dresser, you see a reflection that isn't yours - a young girl in a white dress, standing behind you.\n\n\"You came,\" says Emily's ghost. \"The blood moon rises soon. Have you found Mama's locket? Do you know how to free her?\"",
    choices: [
      { id: "emily_locket", text: "Show her the locket", consequence: "nursery_locket", requires_item: "silver_locket" },
      { id: "ask_help", text: "Ask how to get to the cellar", consequence: "nursery_help" },
      { id: "leave_nursery", text: "Leave the nursery", consequence: "upstairs" }
    ],
    is_ending: false
  },
  nursery_locket: {
    id: "nursery_locket",
    title: "Emily's Gift",
    description: "Emily's ghost reaches for the locket. Her hand passes through it, but the locket glows briefly.\n\n\"Mama gave this to me on my last birthday. She said it would protect me.\" Emily's hollow eyes fill with ghostly tears. \"It didn't.\"\n\nShe looks at you with sudden intensity. \"But it can protect you. The ritual needs Blackwood blood. If you wear the locket, it will recognize Mama's love. It might... it might give you a chance to choose how the ritual ends.\"\n\nThe locket feels warm against your chest. You feel protected.",
    choices: [
      { id: "wear_locket", text: "Wear the locket for protection", consequence: "upstairs", flag: "wearing_locket", stat_change: { courage: 15 } },
      { id: "ask_cellar", text: "Ask about the cellar", consequence: "nursery_help" }
    ],
    is_ending: false
  },
  nursery_help: {
    id: "nursery_help",
    title: "Emily's Guidance",
    description: "\"The cellar door is hidden under the stairs,\" Emily says. \"Papa kept it locked. The key is in the carriage house - he always left it there, thinking no one would dare take it.\"\n\nShe looks at you hopefully. \"You have the key, don't you? Or you can find it. Please, you must hurry. The blood moon... it changes everything.\"\n\nShe touches the music box, and it begins playing again - a different tune now. Something hopeful.\n\n\"This was Mama's favorite. She said it reminded her of spring. I want her to hear it again. Please... free her.\"",
    choices: [
      { id: "promise_emily", text: "Promise to free Eleanor", consequence: "upstairs", flag: "promised_emily", stat_change: { courage: 10 } },
      { id: "leave_nursery", text: "Leave to prepare", consequence: "upstairs" }
    ],
    is_ending: false
  },
  bedroom: {
    id: "bedroom",
    title: "The Master Bedroom",
    description: "This was Eleanor's room. The scent of dried flowers mingles with something else - decay. The bed is perfectly made, but dust covers everything else.\n\nA vanity mirror reflects the room, but you notice something odd - the reflection shows a woman sitting at the vanity, brushing her hair. She's beautiful, with dark hair and sad eyes. The same woman from the locket.\n\nShe notices you in the reflection and turns. Her mouth moves, but no sound comes out. She points to the cellar, then clasps her hands in prayer.",
    choices: [
      { id: "speak_eleanor", text: "Try to communicate with her", consequence: "eleanor_ghost" },
      { id: "search_room", text: "Search the room for clues", consequence: "search_bedroom" },
      { id: "leave_bedroom", text: "Leave the room", consequence: "upstairs" }
    ],
    is_ending: false
  },
  eleanor_ghost: {
    id: "eleanor_ghost",
    title: "Eleanor's Spirit",
    description: "You approach the mirror. Eleanor's ghost steps out of the reflection, her form flickering between solid and transparent.\n\n\"The heir,\" she says, her voice like a whisper on the wind. \"You came. Edmund called you here, but you can choose.\"\n\nShe shows you visions: the cellar, a ritual circle, her own body floating in the center, preserved by dark magic.\n\n\"He trapped me between life and death. The ritual is incomplete. He needs your blood to finish it - to bind my soul forever so he can inhabit my body. Immortality through theft.\"\n\nHer hand touches your face. It's cold, but not unkind.\n\n\"You can stop this. The book in the carriage house shows how. Free me, and Edmund will be destroyed. Let him complete the ritual, and I will be trapped forever. Choose.\"\n\nShe fades back into the mirror.",
    choices: [
      { id: "promise_free", text: "Promise to free her", consequence: "upstairs", flag: "promised_eleanor", stat_change: { knowledge: 10, courage: 10 } },
      { id: "ask_how", text: "Ask how to free her", consequence: "eleanor_instructions" }
    ],
    is_ending: false
  },
  eleanor_instructions: {
    id: "eleanor_instructions",
    title: "The Path to Freedom",
    description: "Eleanor's spirit lingers a moment longer.\n\n\"The counter-ritual requires three things: my true name - Eleanor Marie Blackwood; a silver object I treasured - the locket, buried with Emily; and a willing blood offering.\"\n\nShe looks at you with profound sadness.\n\n\"The blood must be given freely, not taken. That is the key. Edmund's ritual requires stolen blood. The counter-ritual needs sacrificed blood. You must choose to give it.\"\n\n\"The cellar is under the stairs. The key is in the carriage house. You have until the blood moon reaches its peak. After that... Edmund will take what he needs, willing or not.\"\n\nShe points to the window. The moon is reddening. Time is running out.",
    choices: [
      { id: "go_cellar_now", text: "Head to the cellar immediately", consequence: "cellar_locked" },
      { id: "gather_supplies", text: "Gather everything you need first", consequence: "upstairs", flag: "knows_counter_ritual" }
    ],
    is_ending: false
  },
  search_bedroom: {
    id: "search_bedroom",
    title: "Eleanor's Secrets",
    description: "You search through the dusty room. In a drawer, you find letters - love letters from Edmund to Eleanor, written before his descent into madness. They speak of a happy marriage, a beloved daughter.\n\nThe last letter is different. It's from Eleanor to Edmund:\n\n\"I know what you have become. I cannot let you harm our daughter. I have sent Emily away to safety, but I will stay. I will be the vessel if I must, to spare her. But know this - I will fight you until my last breath, and even in death, I will find a way to stop you.\"\n\nShe sacrificed herself to protect her daughter. But Emily died anyway.\n\nUnder the letters, you find a small vial of holy water.",
    choices: [
      { id: "take_water", text: "Take the holy water", consequence: "upstairs_water", gives_item: "holy_water" },
      { id: "leave_room", text: "Leave the room", consequence: "upstairs" }
    ],
    is_ending: false
  },
  upstairs_water: {
    id: "upstairs_water",
    title: "Armed with Faith",
    description: "The vial of holy water glows faintly in your hand. Perhaps it will help against the dark forces in the cellar.\n\nYou hear footsteps below. Someone - or something - is moving in the manor. Time is running out.",
    choices: [
      { id: "nursery", text: "Check the nursery", consequence: "nursery" },
      { id: "library", text: "Try the library", consequence: "library_locked" },
      { id: "cellar", text: "Go to the cellar", consequence: "cellar_locked" }
    ],
    is_ending: false
  },
  library_locked: {
    id: "library_locked",
    title: "The Sealed Library",
    description: "The library doors are sealed tight, held shut by some unnatural force. Strange symbols are carved into the wood - protection runes, you realize, but placed to keep something IN, not out.\n\nFrom behind the doors, you hear whispering - countless voices speaking in unison, reciting words in a language older than English. The sound makes your skin crawl.\n\nThis is where Edmund found the ritual. This is where the darkness began.\n\nPerhaps with the right knowledge or tools, you could unseal these doors. But do you want to?",
    choices: [
      { id: "force_library", text: "Try to force the doors open", consequence: "library_force", stat_change: { courage: 5, sanity: -10 } },
      { id: "leave_library", text: "Leave it sealed", consequence: "upstairs" }
    ],
    is_ending: false
  },
  library_force: {
    id: "library_force",
    title: "The Forbidden Library",
    description: "You push against the doors with all your might. The runes glow red-hot, burning your hands, but the doors finally give way.\n\nInside, the library is in chaos. Books float in the air, pages turning of their own accord. In the center, on a pedestal, lies the source of the whispers - an ancient tome bound in dark leather.\n\nThis is the Book of Shadows that Edmund used. It's still active, still seeking to complete its purpose.\n\nThe whispers grow louder: \"BLOOD... BINDING... ETERNITY...\"\n\nYou could destroy the book - if you have the means. Or you could close the doors and leave this evil contained.",
    choices: [
      { id: "destroy_book", text: "Destroy the book with holy water", consequence: "book_destroyed", requires_item: "holy_water" },
      { id: "close_doors", text: "Seal the doors again", consequence: "upstairs", stat_change: { sanity: -15 } },
      { id: "read_book", text: "Read from the book", consequence: "dark_knowledge", stat_change: { knowledge: 30, sanity: -25 } }
    ],
    is_ending: false
  },
  book_destroyed: {
    id: "book_destroyed",
    title: "The Book Burns",
    description: "You pour the holy water onto the ancient tome. It screams - a horrible, inhuman sound. The book smokes and burns, pages dissolving into ash.\n\nThe whispers stop abruptly. The floating books fall to the floor. The library is still.\n\nBy destroying the source of the dark knowledge, you have weakened Edmund's hold on this world. The ritual in the cellar will be harder to complete - but not impossible. His original spell still holds Eleanor.\n\nYou feel a weight lift from your shoulders. The holy water is gone, but you've struck a blow against the darkness.",
    choices: [
      { id: "to_cellar", text: "Head to the cellar while you can", consequence: "cellar_locked" }
    ],
    is_ending: false,
    flag: "book_destroyed",
    stat_change: { courage: 15 }
  },
  dark_knowledge: {
    id: "dark_knowledge",
    title: "The Dark Truth",
    description: "You open the book and read. The words sear themselves into your mind - knowledge of binding, of death, of power over souls.\n\nYou see the full ritual now: Edmund's plan to inhabit Eleanor's body, using your blood as the seal. But you also see something else - a hidden clause. The ritual can be turned. If the blood offering is given willingly, with pure intent, the binding reverses. The caster becomes the bound.\n\nYou could trap Edmund in Eleanor's place. But the price... the price is your humanity. You would become the vessel, trapped between worlds.\n\nThe knowledge burns in your mind. You have learned too much. The book laughs - a sound like breaking bones.",
    choices: [
      { id: "flee_library", text: "Close the book and flee", consequence: "upstairs", stat_change: { sanity: -20 } }
    ],
    is_ending: false,
    flag: "knows_reversal"
  },
  
  // ===== CELLAR - FINAL CONFRONTATION =====
  cellar: {
    id: "cellar",
    title: "The Ritual Chamber",
    description: "The key turns, and the door swings open on its own. Stone steps lead down into darkness, lit by flickering candles that ignite as you descend.\n\nThe cellar is vast - far larger than the manor above. In the center, a ritual circle glows with crimson light. Floating in the center is Eleanor Blackwood, preserved as she was in life, her eyes open but unseeing.\n\nAt the edge of the circle stands a figure - Lord Edmund Blackwood, preserved by dark magic, barely more than a skeleton in rotted clothes. He turns to you with empty eye sockets.\n\n\"The heir arrives,\" he rasps. \"The blood moon is upon us. The ritual will be completed tonight - one way or another.\"\n\nThe moon through the small window is blood red. Time has run out.",
    choices: [
      { id: "fight_edmund", text: "Attack Edmund directly (requires silver dagger)", consequence: "fight_cellar", requires_item: "silver_dagger" },
      { id: "counter_ritual", text: "Perform the counter-ritual (requires locket + ritual book)", consequence: "counter_ritual_start", requires_item: "silver_locket,ritual_book" },
      { id: "converse_edmund", text: "Speak with Edmund", consequence: "edmund_talk" },
      { id: "free_eleanor", text: "Try to free Eleanor from the circle", consequence: "eleanor_direct" }
    ],
    is_ending: false
  },
  edmund_talk: {
    id: "edmund_talk",
    title: "The Lord of the Manor",
    description: "Edmund's skeletal form steps closer, but stays within the shadows.\n\n\"You wonder why you? Why I called you here?\" His voice is dry leaves and cracking bones. \"The ritual requires Blackwood blood. My line... ended with me. But branches of the family tree spread far. I searched for decades, and found you.\"\n\nHe gestures to Eleanor. \"My beloved wife. She opposed me, tried to stop me. So I bound her, between life and death. She is the vessel - young, healthy, beautiful. I will wear her like a garment.\"\n\nHis empty sockets fix on you.\n\n\"Your blood will seal the binding. Give it willingly, and I will let you live - as my servant, immortal like me. Fight me, and I will take it anyway, and you will die screaming. Choose.\"\n\nThe ritual circle pulses with dark energy.",
    choices: [
      { id: "submit_edmund", text: "Submit to Edmund's will", consequence: "dark_ending" },
      { id: "defy_edmund", text: "Defy him", consequence: "defy_cellar" },
      { id: "trick_edmund", text: "Pretend to submit, then strike", consequence: "trick_cellar" }
    ],
    is_ending: false
  },
  fight_cellar: {
    id: "fight_cellar",
    title: "Battle with the Undead",
    description: "You draw the silver dagger and charge at Edmund. He raises a withered hand, and dark energy slams into you, but the dagger glows, deflecting the worst of it.\n\nYou strike, and the silver blade sinks into his rotted flesh. He screams - a sound that tears at your sanity. Black blood oozes from the wound.\n\n\"Fool!\" he howls. \"I am already dead! You cannot kill what has no life!\"\n\nHe tears the dagger from his body and hurls it aside. But you've weakened him. The ritual circle flickers. Eleanor's form wavers.\n\nYou have a moment - a brief window - to act.",
    choices: [
      { id: "finish_ritual_counter", text: "Complete the counter-ritual while he's weakened", consequence: "counter_ritual_start", requires_item: "silver_locket" },
      { id: "retrieve_dagger", text: "Retrieve the dagger and strike again", consequence: "final_strike" },
      { id: "free_eleanor_now", text: "Try to pull Eleanor from the circle", consequence: "eleanor_rescue" }
    ],
    is_ending: false
  },
  defy_cellar: {
    id: "defy_cellar",
    title: "Stand Against Darkness",
    description: "\"No,\" you say. \"I won't be part of this. Release her, or I will find a way to stop you.\"\n\nEdmund laughs - a horrible, rattling sound. \"You think you have a choice? The ritual is already in motion. The blood moon has risen. Your presence here completes the circle.\"\n\nThe crimson light intensifies. You feel your blood beginning to heat, responding to the dark magic.\n\n\"But perhaps,\" Edmund continues, \"you think you can turn my own ritual against me? That has been done before... by my brother Marcus. He wrote the counter-ritual, you know. Did you find it? Did he leave it for you?\"\n\nHis skeleton grin widens. \"Even if you have it, you need three things: her true name - Eleanor Marie Blackwood. A silver object she treasured - the locket, which I'm sure you've found. And a willing blood sacrifice.\"\n\n\"Are you willing to die to stop me?\"",
    choices: [
      { id: "yes_willing", text: "\"Yes. I am willing.\"", consequence: "counter_ritual_start", requires_item: "silver_locket" },
      { id: "not_sure", text: "Hesitate", consequence: "hesitation" }
    ],
    is_ending: false
  },
  trick_cellar: {
    id: "trick_cellar",
    title: "A Desperate Gambit",
    description: "You bow your head, pretending to submit. \"I understand, Lord Blackwood. Immortality... it's what we all want, isn't it?\"\n\nEdmund's skeletal face contorts into something like a smile. \"Yesss... the blood calls to blood. You see the wisdom of my plan.\"\n\nHe reaches out a withered hand. \"Come, then. Join me in the circle. Give your blood willingly, and we will both live forever.\"\n\nYou step closer. Closer. Close enough.\n\nYou have one chance. If you have the dagger, you can strike. If you have the holy water, you can burn him. If you have the locket and know the ritual, you can turn the tables.",
    choices: [
      { id: "strike_now", text: "Strike with the silver dagger", consequence: "critical_strike", requires_item: "silver_dagger" },
      { id: "holy_water_strike", text: "Throw the holy water", consequence: "holy_burn", requires_item: "holy_water" },
      { id: "begin_counter", text: "Begin the counter-ritual", consequence: "counter_ritual_start", requires_item: "silver_locket" }
    ],
    is_ending: false
  },
  critical_strike: {
    id: "critical_strike",
    title: "The Killing Blow",
    description: "You drive the silver dagger into Edmund's chest, directly into his unbeating heart. He screams - a sound that shakes the cellar walls. The ritual circle fractures.\n\n\"NO!\" he howls. \"The ritual! It cannot be interrupted!\"\n\nWithout the completion, the binding begins to unravel. But Edmund clings to existence, his spirit too strong to simply fade.\n\n\"If I cannot have eternity,\" he rasps, \"then NEITHER CAN SHE!\"\n\nHe lunges toward Eleanor's floating form, trying to drag her into death with him.\n\nYou have seconds to act. The counter-ritual could save her - if you perform it now, giving your blood willingly.",
    choices: [
      { id: "save_eleanor", text: "Complete the counter-ritual to save Eleanor", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "watch_end", text: "Watch as the ritual collapses", consequence: "neutral_ending" }
    ],
    is_ending: false
  },
  holy_burn: {
    id: "holy_burn",
    title: "Purifying Fire",
    description: "You hurl the vial of holy water into Edmund's face. It splashes across his skull, and he screams as holy fire burns through the dark magic holding him together.\n\n\"NO! The light! IT BURNS!\"\n\nHis form begins to crumble, the ancient lich unable to withstand the blessed water. The ritual circle wavers and dims.\n\nEleanor's body descends slowly toward the ground. She's still bound, but the connection to Edmund is weakening.\n\nAs Edmund's skeleton collapses to ash, his last words echo: \"The binding... will hold... without me... she will fade...\"\n\nThe counter-ritual is still needed to free her completely.",
    choices: [
      { id: "counter_now", text: "Perform the counter-ritual", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "cannot_save", text: "You don't have what you need", consequence: "tragic_ending" }
    ],
    is_ending: false
  },
  counter_ritual_start: {
    id: "counter_ritual_start",
    title: "The Ritual of Release",
    description: "You step toward the ritual circle, the silver locket in your hand. The counter-ritual from the book burns in your memory:\n\n\"I call upon the binding, the chains that hold the soul in place. By the true name - Eleanor Marie Blackwood - I name the bound one. By the silver that she treasured -\" you hold up the locket \"- I offer connection to her mortal life. By blood freely given -\"\n\nYou need to draw your own blood. Willingly. Not taken by force, but offered in sacrifice.\n\nEdmund howls in rage. \"NO! You cannot! The ritual is MINE!\"\n\nHe lunges at you. You have moments to complete it.",
    choices: [
      { id: "complete_good", text: "Complete the ritual to free Eleanor", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "complete_secret", text: "Complete the ritual to take the power yourself", consequence: "secret_ending", requires_item: "silver_locket" },
      { id: "interrupted", text: "Edmund stops you", consequence: "struggle" }
    ],
    is_ending: false
  },
  eleanor_direct: {
    id: "eleanor_direct",
    title: "Reaching Eleanor",
    description: "You rush toward Eleanor's floating form. As you cross into the ritual circle, pain explodes through your body. The dark magic recognizes you - Blackwood blood - and tries to bind you.\n\nYou reach Eleanor. Her eyes are open, aware, pleading. She cannot speak, but her spirit reaches for you.\n\nEdmund's laughter echoes behind you. \"Yes! Come closer! The circle needs only one more thing - YOUR BLOOD!\"\n\nYou have one chance. You can try to pull her out of the circle, but the binding might tear her soul apart. Or you can turn and face Edmund.",
    choices: [
      { id: "pull_eleanor", text: "Pull Eleanor from the circle", consequence: "eleanor_rescue" },
      { id: "turn_fight", text: "Turn and face Edmund", consequence: "defy_cellar" }
    ],
    is_ending: false
  },
  eleanor_rescue: {
    id: "eleanor_rescue",
    title: "The Soul's Choice",
    description: "You grab Eleanor's hand. The moment you touch her, images flood your mind - her life, her love, her sacrifice, her imprisonment. She's been aware for over a century, trapped, unable to move on.\n\nYou try to pull her from the circle, but the binding holds. She shakes her head. It won't work.\n\nHer spirit speaks directly to your mind: \"The only way... is the counter-ritual. My true name - Eleanor Marie. The locket. And willing blood.\"\n\nShe looks at you with infinite gratitude. \"You came for us. Emily... is she...?\"\n\nYou tell her about Emily's ghost, still waiting in the garden.\n\n\"My daughter,\" Eleanor weeps. \"Please... free us both. End this.\"\n\nEdmund approaches from behind. Time is up.",
    choices: [
      { id: "final_choice_good", text: "Complete the counter-ritual", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "final_choice_fail", text: "You don't have what you need", consequence: "dark_ending" }
    ],
    is_ending: false
  },
  hesitation: {
    id: "hesitation",
    title: "The Moment Passes",
    description: "Your hesitation is all Edmund needs. The blood moon reaches its peak, and the ritual completes itself.\n\nYour blood heats to boiling. You try to scream, but no sound comes. The dark magic takes what it needs, draining your life force to bind Eleanor's soul forever.\n\nAs the darkness claims you, you see Edmund's spirit flowing into Eleanor's body. She opens her eyes - but it's not her. It's him, wearing her like a suit.\n\n\"Thank you, heir,\" Edmund says in Eleanor's voice. \"Your sacrifice will be remembered... briefly.\"\n\nThe last thing you see is your own body, drained of blood, as Edmund Blackwood walks free in his wife's immortal form.",
    choices: [],
    is_ending: true,
    ending_type: "dark"
  },
  struggle: {
    id: "struggle",
    title: "The Final Struggle",
    description: "Edmund's skeletal hands close around your throat. The ritual circle burns around you both. You have the locket, but you need one free moment to complete the counter-ritual.\n\nEleanor's spirit suddenly flares with light. She's fighting from within, holding Edmund back.\n\n\"NOW!\" her voice echoes in your mind. \"I can't hold him long!\"\n\nYou have a split second. Choose: free Eleanor, or let the darkness win.",
    choices: [
      { id: "finish_good", text: "Complete the counter-ritual", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "fail", text: "Edmund overpowers you", consequence: "dark_ending" }
    ],
    is_ending: false
  },
  final_strike: {
    id: "final_strike",
    title: "The Last Stand",
    description: "You dive for the silver dagger and raise it against Edmund. He's wounded, but not destroyed.\n\n\"Foolish heir! I have had a century to prepare for this!\"\n\nDark energy slams into you. The ritual circle flares crimson. The blood moon peaks through the window.\n\nEverything hangs in the balance. You have one chance - give your blood willingly to the counter-ritual, or fight Edmund directly and risk everything.",
    choices: [
      { id: "good_sacrifice", text: "Sacrifice yourself to complete the counter-ritual", consequence: "good_ending", requires_item: "silver_locket" },
      { id: "direct_fight", text: "Fight Edmund to the death", consequence: "final_battle" }
    ],
    is_ending: false
  },
  final_battle: {
    id: "final_battle",
    title: "Battle for the Soul",
    description: "You face Edmund with the silver dagger raised. The ritual circle writhes around you both as the blood moon peaks.\n\n\"Then we end this,\" Edmund rasps. \"Mano a mano. Blood to blood.\"\n\nHe's weaker than before, but still powerful. You'll need to destroy his physical form completely to stop him.\n\nThe battle is brutal. Dark magic tears at you, but the silver dagger burns through his defenses. In the end, you drive the blade through his skull.\n\nHe crumbles to ash. But without the counter-ritual, Eleanor's soul fades with him.\n\n\"Thank you,\" her whisper echoes. \"Tell Emily... I love her...\"\n\nShe's gone. The manor is silent. You've survived, but at what cost?",
    choices: [],
    is_ending: true,
    ending_type: "neutral"
  },
  
  // ===== ENDINGS =====
  good_ending: {
    id: "good_ending",
    title: "The Light Breaks Through",
    description: "You slice your palm and let your blood fall onto the silver locket. \"Eleanor Marie Blackwood, I free you!\"\n\nThe ritual circle shatters. Light explodes from Eleanor's form as her soul is released from its century-long imprisonment.\n\nEdmund screams as his anchor to the world dissolves. \"NO! I will not be denied! I will not—\"\n\nHis form unravels, his spirit finally dragged to whatever hell awaits him.\n\nEleanor's spirit stands before you, young and beautiful again. She touches your face with a warm hand.\n\n\"Thank you. You have freed us all.\"\n\nEmily appears beside her mother, no longer a ghost, but a radiant spirit. They embrace, their forms glowing brighter and brighter.\n\n\"We can move on now,\" Eleanor says. \"As should you. The manor is yours, but the darkness is gone. Live well, heir of Blackwood. You have earned it.\"\n\nAs dawn breaks over the manor, the spirits of Eleanor and Emily Blackwood ascend to the light. You stand in the cellar, exhausted but triumphant.\n\nThe curse is broken. The manor is free. And somewhere, in the light, a mother and daughter are together at last.",
    choices: [],
    is_ending: true,
    ending_type: "good"
  },
  secret_ending: {
    id: "secret_ending",
    title: "The Blackwood Legacy",
    description: "As you speak the ritual words, something shifts inside you. The power of the binding doesn't release Eleanor - it flows into you.\n\nYou feel Edmund's spirit being torn apart, his essence absorbed into your own. The knowledge of centuries, the dark power of the ritual, all of it becomes yours.\n\nEleanor's spirit looks at you with a mixture of gratitude and fear. \"You... you took his power. Not just freed me... you consumed him.\"\n\nYou feel the change. You are no longer just the heir - you are the new Lord of Blackwood Manor. Immortal. Powerful. Bound to this place.\n\n\"The manor called you here for a reason,\" Eleanor's spirit says. \"The blood recognizes its own. Edmund was wrong - the ritual was never about stealing life. It was about claiming a legacy.\"\n\nShe and Emily fade into the light, finally free. But you remain, the master of Blackwood Manor, your eyes reflecting the blood moon's glow.\n\nAs dawn breaks, you stand at the window, looking out over your domain. The manor is yours. The power is yours. The curse has become your birthright.\n\nWelcome home, Lord Blackwood.",
    choices: [],
    is_ending: true,
    ending_type: "secret"
  },
  dark_ending: {
    id: "dark_ending",
    title: "The Ritual Complete",
    description: "The blood moon reaches its zenith. Edmund's laughter echoes through the cellar as your blood - willing or not - completes the ancient ritual.\n\nPain consumes you as your life force is drained. The last thing you see is Edmund's spirit flowing into Eleanor's body, her eyes opening with his malevolent intelligence.\n\n\"At last,\" he says in Eleanor's voice, running her hands over her youthful body. \"A century of preparation, and it is finally complete.\"\n\nHe turns to your fallen form. \"Your sacrifice will be remembered, heir. You have served your purpose.\"\n\nAs darkness claims you, you hear a child crying in the garden - Emily, still trapped, still waiting for a salvation that will never come.\n\nThe manor stands silent under the blood moon, its master finally victorious. The Blackwood legacy continues... in darkness.",
    choices: [],
    is_ending: true,
    ending_type: "dark"
  },
  neutral_ending: {
    id: "neutral_ending",
    title: "The Long Night Ends",
    description: "As dawn breaks over the manor, you emerge from the cellar. The ritual has failed - both Edmund's binding and your attempt to stop it.\n\nEleanor's spirit has faded, finally released by the destruction of the ritual circle, but unable to find peace without the proper counter-ritual. Emily remains in the garden, waiting for a mother who has already moved on.\n\nYou have survived the night, but the mystery of Blackwood Manor remains unsolved. The curse is weakened, but not broken. Perhaps one day, another heir will come to finish what you could not.\n\nAs you walk through the iron gates, you notice the family crest - a raven perched on a skull. Underneath, the motto: \"Sanguineus Sanguinem Vocat.\"\n\nBlood calls to blood.\n\nYou will carry the weight of this night forever. The manor stands silent behind you, keeping its secrets, waiting for the next blood moon.",
    choices: [],
    is_ending: true,
    ending_type: "neutral"
  },
  tragic_ending: {
    id: "tragic_ending",
    title: "A Pyrrhic Victory",
    description: "Edmund is destroyed, but without the locket, you cannot complete the counter-ritual. Eleanor's spirit fades before your eyes.\n\n\"Thank you,\" she whispers. \"For ending him. Even if I cannot be saved...\"\n\nEmily appears beside her mother, her ghostly form flickering. \"Mama? Why are you leaving?\"\n\n\"I must go, my love. But you can stay. You can wait for someone who can help us both.\"\n\nEleanor fades into the light. Emily remains, crying softly, bound to the garden for eternity.\n\nYou have won, but at a terrible cost. The manor is half-freed - Edmund gone, but Eleanor lost, Emily trapped.\n\nAs you leave, you make a silent promise: you will find a way. You will return with the locket. You will not leave a child alone in the darkness.\n\nThe manor stands waiting. The story is not over.",
    choices: [],
    is_ending: true,
    ending_type: "neutral"
  }
};
