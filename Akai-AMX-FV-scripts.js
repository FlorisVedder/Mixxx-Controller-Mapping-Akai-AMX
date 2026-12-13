/**
 * Required controller object for Mixxx.
 *
 * Connected by the functionprefix attribute in the midi.xml file.
 *
 * @see https://github.com/mixxxdj/mixxx/wiki/Midi-Scripting#script-file-header
 */
var AMXFV = {};
// Human 1-based MIDI channel number, like the DN midiChannel setting.
// The AMX sends everything on one channel; the status-byte low nibble
// is one less (see the Element class below).
AMXFV.midiChannel = 1;

// MIDI 1.0 Channel Voice message classes (status byte high nibble), in spec order.
const NOTE_OFF = 0x80 + AMXFV.midiChannel - 1;
const NOTE_ON = 0x90 + AMXFV.midiChannel - 1;
const CONTROL_CHANGE = 0xB0 + AMXFV.midiChannel - 1;
const PITCH_BEND = 0xE0 + AMXFV.midiChannel - 1;
const SWITCH_ON = 0x01;
const VALUE_ON = 0X7F;
const VALUE_OFF = 0X00;
const ENCODER_LEFT = 0X7F;
const ENCODER_RIGHT = 0X01;

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*     Central object that describes the controller.                *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Central object to store and get midi mapping values.
 */
AMXFV.GlobalMapping = function () {
};

AMXFV.GlobalMapping.prototype = {
    layout: {
        'panel': 0x01,
        'search': [0x02, 0x03],
        'load': [0x04, 0x05],
        'shift': 0x00,
        'sync': [0x06, 0x07],
        'cue': [0x08, 0x09],
        'play': [0x0A, 0x0B],
        'pflPressOnly': [0x0C, 0x0D],
        'gain': [0x3C, 0x3D],
        'eqTrebleMSB': [0x0A, 0x0E],
        'eqTrebleLSB': [0x2A, 0x2E],
        'eqMidMSB': [0x09, 0x0D],
        'eqMidLSB': [0x29, 0x2D],
        'eqBassMSB': [0x08, 0x0C],
        'eqBassLSB': [0x28, 0x2C],
        'filterMSB': [0x0F, 0x10],
        'filterLSB': [0x2F, 0x30],
        'lineFaderMSB': [0x07, 0x0B],
        'lineFaderLSB': [0x27, 0x2B],
        'cueMix': 0x37,
        'cueGain': 0x33,
        'master': 0x32,
        'xfadeRevSwitch': 0x3A,
        'browseTurn': 0x3B,
        'browseClick': 0x1A,
        'crossFaderMSB': 0x01,
        'crossFaderLSB': 0x21,
        'vuMeter': [0x40, 0x41],
        'vuMeterMasterL': 0x3E,
        'vuMeterMasterR': 0x3F,
    },

    getControl: function(controlName, layoutIndex) {
        if (typeof layoutIndex === 'number'
            && Array.isArray(this.layout[controlName])
            && typeof this.layout[controlName][layoutIndex] === 'number'
        ) {
            return this.layout[controlName][layoutIndex];
        }

        if (typeof this.layout[controlName] === 'number') {
            return this.layout[controlName];
        }

        console.warn(`no valid midi number found for control name: ${controlName}`);
    }

}

/**
 * Extension of the mapping object for a specific index and deck number.
 *
 * @param {number} index
 *   Starting with 0 for usage in an array. So your first set of controls has index 0, your second has index 1.
 * @param {number} groupNumber
 *   Referring to the group numbers as Mixxx expect them. So 1 for the first group, 2 for the second. In the Mixxx
 *   documentation this number is referred to as N. See: https://manual.mixxx.org/2.6/en/chapters/appendix/mixxx_controls.html#decks-preview-decks-and-samplers
 */
AMXFV.groupMapping = function (index, groupNumber) {

    this.getIndex = function () {
        return index;
    };
    this.getGroupNumber = function () {
        return groupNumber;
    };

    this.getControl = function(controlName, overwriteIndex) {
        let layoutIndex = index;
        if (typeof overwriteIndex === 'number') {
            layoutIndex = overwriteIndex;
        }

        if (typeof this.layout[controlName][layoutIndex] === 'number') {
            return this.layout[controlName][layoutIndex];
        }

        console.warn(`no valid midi number found for control name: ${controlName}`);
    };

}

AMXFV.groupMapping.prototype = AMXFV.GlobalMapping.prototype;

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*      Hardware layout — Element objects (AGENTS.md section 3)     *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Base of the hardware layout: the shared Element class (standard
 * section 3). One Element per control number and 1-based MIDI channel,
 * computing the per-signal-class status words once. Verbatim the
 * VCI-400 class, so the Element contract stays identical across all
 * mappings.
 */
AMXFV.midiMapBase = function () {
    this.Element = function (midiChannel, controlNumber) {
        let midiIncrement = midiChannel - 1;
        this.controlNumber = controlNumber;
        // MIDI 1.0 Channel Voice status getters, in spec order.
        this.noteOff = NOTE_OFF + midiIncrement;
        this.noteOn = NOTE_ON + midiIncrement;
        this.controlChange = CONTROL_CHANGE + midiIncrement;
        this.pitchBend = PITCH_BEND + midiIncrement;
    };
};

/**
 * Controller base of the AMX maps: the shared plan, held exactly
 * once; plan only, the concrete maps below own the Element tables.
 *
 * Unlike the channel-per-side DN the AMX sends everything on one
 * channel: its per-side controls are control-number pairs instead,
 * so the side rides on the map constructors of the per-side
 * sections (midiMapDeckLeft / midiMapDeckRight) like the DN
 * control side rides on its channel.
 */
AMXFV.midiMapBaseAMX = function (instance) {
    this.prototype = AMXFV.midiMapBase;
    this.prototype.call(this);

    this.channel = AMXFV.midiChannel;
    this.instance = instance;

    const GROUP_NUMBERS = {
        'Left': 1,
        'Right': 2,
    };
    this.getGroupNumber = function () {
        return GROUP_NUMBERS[instance];
    };

    // Side-named deck numbers containers that have controls
    // for both groups. Like the Librry container where the
    // load buttons support another group on shift then in
    // unshift condition.
    this.groupNumbers = GROUP_NUMBERS;
};

/**
 * The global map: the global section, a single channel section, so
 * no instance axis (VCI-like); the search (layer) buttons are two
 * distinct hardware controls, named by their side.
 */
AMXFV.midiMapGlobal = function () {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this);

    this.input = {
        'shift': new this.Element(this.channel, 0x00),
        'searchLeft': new this.Element(this.channel, 0x02),
        'searchRight': new this.Element(this.channel, 0x03),
    };
};

/**
 * The library map: the library section, a single channel section, so
 * no instance axis (VCI-like); the load buttons are two distinct
 * hardware controls, named by their side like the search buttons.
 */
AMXFV.midiMapLibrary = function () {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this);

    this.input = {
        'browseTurn': new this.Element(this.channel, 0x3B),
        'browseClick': new this.Element(this.channel, 0x1A),
        'loadLeft': new this.Element(this.channel, 0x04),
        'loadRight': new this.Element(this.channel, 0x05),
    };
};

/**
 * The master map: the master section, a single channel section, so
 * no instance axis (VCI-like); the master VU pair is the section's
 * output side, consumed by the unbuffered vuMeter helpers.
 */
AMXFV.midiMapMaster = function () {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this);

    this.input = {
        'cueMix': new this.Element(this.channel, 0x37),
        'cueGain': new this.Element(this.channel, 0x33),
        'master': new this.Element(this.channel, 0x32),
        'xfadeRevSwitch': new this.Element(this.channel, 0x3A),
        'crossFaderMSB': new this.Element(this.channel, 0x01),
        'crossFaderLSB': new this.Element(this.channel, 0x21),
    };
    this.output = {
        'vuMeterMasterL': new this.Element(this.channel, 0x3E),
        'vuMeterMasterR': new this.Element(this.channel, 0x3F),
    };
};

/**
 * The left deck map: the per-side hardware of the left deck
 * side, the channel strip (eq, filter, line fader), the
 * transport pair member (gain, sync, cue, play, pfl) and its
 * VU meter. Split per side like the DN's midiMapFX1/FX2: two
 * flat, lookup-free tables read better than one constructor
 * with a per-side pair indirection. Shared by the deck-side
 * containers via the factory, like the VCI's midiMapDecks; the
 * table ships complete with its first consumer, like the DN's
 * midiMapDecks (the transport and VU entries serve the later
 * deck stages).
 */
AMXFV.midiMapDeckLeft = function () {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this, 'Left');

    this.input = {
        'eqTrebleMSB': new this.Element(this.channel, 0x0A),
        'eqTrebleLSB': new this.Element(this.channel, 0x2A),
        'eqMidMSB': new this.Element(this.channel, 0x09),
        'eqMidLSB': new this.Element(this.channel, 0x29),
        'eqBassMSB': new this.Element(this.channel, 0x08),
        'eqBassLSB': new this.Element(this.channel, 0x28),
        'filterMSB': new this.Element(this.channel, 0x0F),
        'filterLSB': new this.Element(this.channel, 0x2F),
        'lineFaderMSB': new this.Element(this.channel, 0x07),
        'lineFaderLSB': new this.Element(this.channel, 0x27),
        'gain': new this.Element(this.channel, 0x3C),
        'sync': new this.Element(this.channel, 0x06),
        'cue': new this.Element(this.channel, 0x08),
        'play': new this.Element(this.channel, 0x0A),
        'pflPressOnly': new this.Element(this.channel, 0x0C),
    };
    this.output = {
        'vuMeter': new this.Element(this.channel, 0x40),
    };
};

/**
 * The right deck map: the right-side counterpart of
 * midiMapDeckLeft.
 */
AMXFV.midiMapDeckRight = function () {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this, 'Right');

    this.input = {
        'eqTrebleMSB': new this.Element(this.channel, 0x0E),
        'eqTrebleLSB': new this.Element(this.channel, 0x2E),
        'eqMidMSB': new this.Element(this.channel, 0x0D),
        'eqMidLSB': new this.Element(this.channel, 0x2D),
        'eqBassMSB': new this.Element(this.channel, 0x0C),
        'eqBassLSB': new this.Element(this.channel, 0x2C),
        'filterMSB': new this.Element(this.channel, 0x10),
        'filterLSB': new this.Element(this.channel, 0x30),
        'lineFaderMSB': new this.Element(this.channel, 0x0B),
        'lineFaderLSB': new this.Element(this.channel, 0x2B),
        'gain': new this.Element(this.channel, 0x3D),
        'sync': new this.Element(this.channel, 0x07),
        'cue': new this.Element(this.channel, 0x09),
        'play': new this.Element(this.channel, 0x0B),
        'pflPressOnly': new this.Element(this.channel, 0x0D),
    };
    this.output = {
        'vuMeter': new this.Element(this.channel, 0x41),
    };
};

/**
 * The deck extras map: a view over the existing hardware maps
 * for the DeckExtras layer, not a hardware definition of its
 * own; every control it lists is defined exactly once, in the
 * map of the hardware section it belongs to (the deck maps for
 * the per-side transport controls, the library map for the load
 * buttons and the browse pair). One constructor with the
 * instance axis only for the group: both instances view the
 * same numbers, only the target group differs.
 */
AMXFV.midiMapDeckExtras = function (instance) {
    this.prototype = AMXFV.midiMapBaseAMX;
    this.prototype.call(this, instance);

    const DECK_LEFT = AMXFV.factory.getMidiMap('midiMapDeckLeft');
    const DECK_RIGHT = AMXFV.factory.getMidiMap('midiMapDeckRight');
    const LIBRARY = AMXFV.factory.getMidiMap('midiMapLibrary');

    this.input = {
        'browseTurn': LIBRARY.input.browseTurn,
        'browseClick': LIBRARY.input.browseClick,
        'loadLeft': LIBRARY.input.loadLeft,
        'loadRight': LIBRARY.input.loadRight,
        'gainLeft': DECK_LEFT.input.gain,
        'gainRight': DECK_RIGHT.input.gain,
        'syncLeft': DECK_LEFT.input.sync,
        'syncRight': DECK_RIGHT.input.sync,
        'cueLeft': DECK_LEFT.input.cue,
        'cueRight': DECK_RIGHT.input.cue,
        'playLeft': DECK_LEFT.input.play,
        'playRight': DECK_RIGHT.input.play,
    };
};

/**
 * The only place map instances are built (standard section 3):
 * constructs each instance on first request and caches it, so every
 * consumer of a channel plan receives the same instance. A MIDI map
 * is the controller's passive message table; the mapping itself
 * lives in the components.
 */
AMXFV.factory = {
    getMidiMap: function(type, instance){
        if (typeof(this.midiMapStorage) === 'undefined') {
            this.midiMapStorage = [];
        }
        if (typeof(instance) !== 'undefined') {
            return this.getMidiMapForInstance(type, instance);
        }
        if (typeof(this.midiMapStorage[type]) === 'undefined') {
            this.midiMapStorage[type] = new AMXFV[type]();
        }
        return this.midiMapStorage[type];
    },
    getMidiMapForInstance: function (type, instance) {
        if (typeof(this.midiMapStorage[type]) === 'undefined') {
            this.midiMapStorage[type] = [];
        }
        if (typeof(this.midiMapStorage[type][instance]) === 'undefined') {
            this.midiMapStorage[type][instance] = new AMXFV[type](instance);
        }
        return this.midiMapStorage[type][instance];
    }
};

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*                Required  Mixxx javascript methods                *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Required Mixxx init function.
 *
 * @see https://github.com/mixxxdj/mixxx/wiki/Midi-Scripting#script-file-header
 */
AMXFV.init = function () {
    this.deckMappingList = [
        new AMXFV.groupMapping(0, 1),
        new AMXFV.groupMapping(1, 2)
    ];

    this.global = new AMXFV.Global(this.factory.getMidiMap('midiMapGlobal'));
    this.library = new AMXFV.Library(this.factory.getMidiMap('midiMapLibrary'));
    this.master = new AMXFV.Master(this.factory.getMidiMap('midiMapMaster'));

    // The mixer controls: fader, filter and eq.
    this.mixerLine = new components.ComponentContainer();
    this.mixerLine.Left = new AMXFV.MixerLine(this.factory.getMidiMap('midiMapDeckLeft'));
    this.mixerLine.Right = new AMXFV.MixerLine(this.factory.getMidiMap('midiMapDeckRight'));

    // The basics: play, que, sync and load.
    this.deckBasics = new components.ComponentContainer();
    this.deckBasics.Left = new AMXFV.DeckBasics(this.factory.getMidiMap('midiMapDeckLeft'));
    this.deckBasics.Right = new AMXFV.DeckBasics(this.factory.getMidiMap('midiMapDeckRight'));

    // Deck Extras: pitch bend (rate), loop, beatjump and playposition.
    this.deckExtras = new components.ComponentContainer();
    this.deckExtras.Left = new AMXFV.DeckExtras(this.factory.getMidiMap('midiMapDeckExtras', 'Left'));
    this.deckExtras.Right = new AMXFV.DeckExtras(this.factory.getMidiMap('midiMapDeckExtras', 'Right'));

    // Add default layers to the layer buttons.
    let defaultLayer = [];
    defaultLayer.push(this.deckBasics);
    defaultLayer.push(this.library);
    this.global.layer1.addDefaultLayer(defaultLayer);
    this.global.layer2.addDefaultLayer(defaultLayer);

    // Add the selection layers to the layer buttons
    this.global.layer1.addSwitchLayerContainer(this.deckExtras.Left);
    this.global.layer2.addSwitchLayerContainer(this.deckExtras.Right);

    // Register the containers that support shift functionality.
    this.global.shiftButton.registerComponent(this.library);
    this.global.shiftButton.registerComponent(this.deckBasics);
    this.global.shiftButton.registerComponent(this.deckExtras);

    // Vu meter connections
    engine.makeUnbufferedConnection("[Channel1]", "vu_meter", AMXFV.vuMeterUpdateLine);
    engine.makeUnbufferedConnection("[Channel2]", "vu_meter", AMXFV.vuMeterUpdateLine);
    engine.makeUnbufferedConnection("[Main]", "vu_meter_left", AMXFV.vuMeterUpdateMaster);
    engine.makeUnbufferedConnection("[Main]", "vu_meter_right", AMXFV.vuMeterUpdateMaster);
};

/**
 * Required Mixxx shutdown function.
 *
 * @see https://github.com/mixxxdj/mixxx/wiki/Midi-Scripting#script-file-header
 */
AMXFV.shutdown = function () {
    this.mixerLine.shutdown();
    this.deckBasics.shutdown();
    this.deckExtras.shutdown();
    this.global.shutdown();

    AMXFV.vuMeterUpdate(CONTROL_CHANGE, AMXFV.deckMappingList[0].getControl('vuMeter'), 0)
    AMXFV.vuMeterUpdate(CONTROL_CHANGE, AMXFV.deckMappingList[1].getControl('vuMeter'), 0)
    const MASTER_OUTPUT = AMXFV.factory.getMidiMap('midiMapMaster').output;
    AMXFV.vuMeterUpdate(CONTROL_CHANGE, MASTER_OUTPUT.vuMeterMasterL.controlNumber, 0)
    AMXFV.vuMeterUpdate(CONTROL_CHANGE, MASTER_OUTPUT.vuMeterMasterR.controlNumber, 0)
};

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*  Components JS implementation for a Global and Master container  *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Global constructor
 *
 * To place global components not related to mixxx controls, e.g. the shift button and buttons to activate layers.
 */
AMXFV.Global = function (midiMap) {
    const INPUT = midiMap.input;

    this.shiftButton = new AMXFV.ShiftButton({
        midiIn: [[INPUT.shift.noteOn, INPUT.shift.controlNumber], [INPUT.shift.noteOff, INPUT.shift.controlNumber]],
    });

    this.layer1 = new AMXFV.LayerButton({
        midiIn: [[INPUT.searchLeft.noteOn, INPUT.searchLeft.controlNumber], [INPUT.searchLeft.noteOff, INPUT.searchLeft.controlNumber]],
    });

    this.layer2 = new AMXFV.LayerButton({
        midiIn: [[INPUT.searchRight.noteOn, INPUT.searchRight.controlNumber], [INPUT.searchRight.noteOff, INPUT.searchRight.controlNumber]],
    });

    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = "[Global]";
        }
    });
};
AMXFV.Global.prototype = new components.ComponentContainer();

/**
 * Constructor for the library group controls in mixxx.
 */
AMXFV.Library = function (midiMap) {
    const INPUT = midiMap.input;

    this.browse = new components.Encoder({
        midiIn: [INPUT.browseTurn.controlChange, INPUT.browseTurn.controlNumber],
        input: function (channel, control, value) {
            if (value === 1) {
                this.inSetParameter(1);
            } else if (value === 127) {
                this.inSetParameter(- 1);
            }
        },
        unshift: function() {
            this.inKey = "MoveVertical";
        },
        shift: function() {
            this.inKey = "MoveHorizontal";
        }
    });

    this.browseClick = new components.Button({
        midiIn: [INPUT.browseClick.noteOn, INPUT.browseClick.controlNumber],
        unshift: function() {
            this.inKey = "GoToItem";
        },
        shift: function() {
            this.inKey = "sort_focused_column";
        },
    });

    this.loadLeft = new components.Button({
        midiIn: [INPUT.loadLeft.noteOn, INPUT.loadLeft.controlNumber],
        unshift: function() {
            this.inKey = "LoadSelectedTrack";
            this.group = `[Channel${midiMap.groupNumbers.Left}]`;
        },
        shift: function() {
            this.inKey = "MoveFocusBackward";
            this.group = '[Library]';
        },
    });

    this.loadRight = new components.Button({
        midiIn: [INPUT.loadRight.noteOn, INPUT.loadRight.controlNumber],
        unshift: function() {
            this.inKey = "LoadSelectedTrack";
            this.group = `[Channel${midiMap.groupNumbers.Right}]`;
        },
        shift: function() {
            this.inKey = "MoveFocusForward";
            this.group = '[Library]'
        },
    });

    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = "[Library]";
        }
    });

};
AMXFV.Library.prototype = new components.ComponentContainer();

/**
 * Constructor for the master group controls in mixxx.
 */
AMXFV.Master = function (midiMap) {
    const INPUT = midiMap.input;

    this.cueMix = new components.Pot({
        midiIn: [INPUT.cueMix.controlChange, INPUT.cueMix.controlNumber],
        inKey: `headMix`
    });

    this.cueGain = new components.Pot({
        midiIn: [INPUT.cueGain.controlChange, INPUT.cueGain.controlNumber],
        inKey: `headGain`
    });

    this.masterGain = new components.Pot({
        midiIn: [INPUT.master.controlChange, INPUT.master.controlNumber],
        inKey: `gain`
    });

    let crossFaderReverse = false;

    this.crossFaderReverseButton = new components.Button({
        midiIn: [INPUT.xfadeRevSwitch.controlChange, INPUT.xfadeRevSwitch.controlNumber],
        input: function (channel, control, value) {
            if (value === SWITCH_ON) {
                engine.setValue(this.group, 'crossfader', -1 * engine.getValue(this.group, 'crossfader'))
                crossFaderReverse = true;
            } else if (value === VALUE_OFF) {
                engine.setValue(this.group, 'crossfader', -1 * engine.getValue(this.group, 'crossfader'))
                crossFaderReverse = false;
            }
        },
    });

    this.crossFader = new components.Pot({
        midiIn: {'lsb': [INPUT.crossFaderLSB.controlChange, INPUT.crossFaderLSB.controlNumber], 'msb': [INPUT.crossFaderMSB.controlChange, INPUT.crossFaderMSB.controlNumber]},
        inKey: 'crossfader',
        inputMSB: function(channel, control, value, status, group) {
            if (crossFaderReverse === true) {
                value = 127 - value;
            }
            components.Pot.prototype.inputMSB.call(this, channel, control, value, status, group);
        },
        inputLSB: function(channel, control, value, status, group) {
            if (crossFaderReverse === true) {
                value = 127 - value;
            }
            components.Pot.prototype.inputLSB.call(this, channel, control, value, status, group);
        },
    });

    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = "[Master]";
        }
    });

};
AMXFV.Master.prototype = new components.ComponentContainer();

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*            Components JS implementations for Deck's              *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Constructor for a channel on the mixer with controls like eq, volume etc.
 *
 * @param {AMXFV.midiMapDeckLeft|AMXFV.midiMapDeckRight} midiMap
 *   Instance of the per-side deck map object.
 */
AMXFV.MixerLine = function (midiMap) {
    const INPUT = midiMap.input;

    components.Deck.call(this, midiMap.getGroupNumber());

    this.equalizerRack = new AMXFV.EqualizerRack(midiMap, 1);

    this.filter = new components.Pot({
        midiIn: {'lsb': [INPUT.filterLSB.controlChange, INPUT.filterLSB.controlNumber], 'msb': [INPUT.filterMSB.controlChange, INPUT.filterMSB.controlNumber]},
        inKey: `super1`,
        group: `[QuickEffectRack1_[Channel${midiMap.getGroupNumber()}]]`
    });

    this.lineFader = new components.Pot({
        midiIn: {'lsb': [INPUT.lineFaderLSB.controlChange, INPUT.lineFaderLSB.controlNumber], 'msb': [INPUT.lineFaderMSB.controlChange, INPUT.lineFaderMSB.controlNumber]},
        inKey: 'volume'
    });

    // Connect all components of this deck to the same control group.
    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = this.currentDeck;
        }
    });
};
AMXFV.MixerLine.prototype = new components.Deck([]);

/**
 * Equalizer rack constructor
 *
 * @param {AMXFV.midiMapDeckLeft|AMXFV.midiMapDeckRight} midiMap
 *   Instance of the per-side deck map object.
 * @param {number} rackNumber
 *   Number of the equalizer rack.
 */
AMXFV.EqualizerRack = function (midiMap, rackNumber) {
    // @TODO provide support for touch control

    const INPUT = midiMap.input;

    this.eqTreble = new components.Pot({
        midiIn: {'lsb': [INPUT.eqTrebleLSB.controlChange, INPUT.eqTrebleLSB.controlNumber], 'msb': [INPUT.eqTrebleMSB.controlChange, INPUT.eqTrebleMSB.controlNumber]},
        inKey: `parameter3`
    });

    this.eqMid = new components.Pot({
        midiIn: {'lsb': [INPUT.eqMidLSB.controlChange, INPUT.eqMidLSB.controlNumber], 'msb': [INPUT.eqMidMSB.controlChange, INPUT.eqMidMSB.controlNumber]},
        inKey: 'parameter2'
    });

    this.eqBass = new components.Pot({
        midiIn: {'lsb': [INPUT.eqBassLSB.controlChange, INPUT.eqBassLSB.controlNumber], 'msb': [INPUT.eqBassMSB.controlChange, INPUT.eqBassMSB.controlNumber]},
        inKey: 'parameter1'
    });

    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = `[EqualizerRack${rackNumber}_[Channel${midiMap.getGroupNumber()}]_Effect1]`;
        }
    });

};
AMXFV.EqualizerRack.prototype = new components.ComponentContainer();

/**
 * Constructor for the most basic deck functionality.
 *
 * This should be de default for the controller.
 * Switching to DeckExtra's can be done by the layer button (search) button on the controller.
 *
 * @param {AMXFV.midiMapDeckLeft|AMXFV.midiMapDeckRight} midiMap
 *   Instance of the per-side deck map object.
 */
AMXFV.DeckBasics = function (midiMap) {
    const INPUT = midiMap.input;

    components.Deck.call(this, midiMap.getGroupNumber());

    // This is in DeckBasics instead of MixerLine because it doubles in shift as pitch,
    // and it can be swapped out for other functionality in a Deck specific layer.
    this.gain = new components.Encoder({
        midiIn: [INPUT.gain.controlChange, INPUT.gain.controlNumber],
        parameterStep: .02,
        input: function (channel, control, value) {
            if (value === ENCODER_RIGHT) {
                this.inSetParameter(this.inGetParameter() + this.parameterStep);
            } else if (value === ENCODER_LEFT) {
                this.inSetParameter(this.inGetParameter() - this.parameterStep);
            }
        },
        unshift: function() {
            this.inKey = "pregain";
            this.parameterStep = 0.025
        },
        shift: function() {
            this.inKey = "rate";
            this.parameterStep = - 0.005
        },
    });

    this.syncButton = new components.SyncButton({
        midiIn: [[INPUT.sync.noteOn, INPUT.sync.controlNumber], [INPUT.sync.noteOff, INPUT.sync.controlNumber]],
        midiOut: [INPUT.sync.noteOn, INPUT.sync.controlNumber],
    });

    this.cueButton = new components.CueButton({
        midiIn: [[INPUT.cue.noteOn, INPUT.cue.controlNumber],[INPUT.cue.noteOff, INPUT.cue.controlNumber]],
        midiOut: [INPUT.cue.noteOn, INPUT.cue.controlNumber],
    });

    this.playButton = new components.PlayButton({
        midiIn: [[INPUT.play.noteOn, INPUT.play.controlNumber], [INPUT.play.noteOff, INPUT.play.controlNumber]],
        midiOut: [INPUT.play.noteOn, INPUT.play.controlNumber]
    });

    this.pflButton = new components.Button({
        midiIn: {
            on:  [INPUT.pflPressOnly.noteOn, INPUT.pflPressOnly.controlNumber],
            off: [INPUT.pflPressOnly.noteOff, INPUT.pflPressOnly.controlNumber],
        },
        inKey: 'pfl',
        inputOn:  function() { this.inSetValue(true); },
        inputOff: function() { this.inSetValue(false); },
    });

    // Connect all components of this deck to the same control group.
    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = this.currentDeck;
        }
    });
};
AMXFV.DeckBasics.prototype = new components.Deck([]);

/**
 * Constructor for additional deck functionality.
 *
 * Use the layer (search) button to switch buttons and encoders to the extra's that are configured here.
 *
 * @param {AMXFV.midiMapDeckExtras} midiMap
 *   Instance of the deck extras map object. Both instances carry
 *   the same numbers; only the target group differs.
 */
AMXFV.DeckExtras = function (midiMap) {
    const INPUT = midiMap.input;

    components.Deck.call(this, midiMap.getGroupNumber());

    this.playPosition = new components.Encoder({
        midiIn: [INPUT.browseTurn.controlChange, INPUT.browseTurn.controlNumber],
        inKey: "playposition",
        input: function (channel, control, value) {
            if (value === ENCODER_RIGHT) {
                this.inSetParameter(this.inGetParameter() + this.parameterStep);
            } else if (value === ENCODER_LEFT) {
                this.inSetParameter(this.inGetParameter() - this.parameterStep);
            }
        },
        unshift: function() {
            this.parameterStep = 0.007
        },
        shift: function() {
            this.parameterStep = 0.0002
        },
    });

    this.quantize = new components.Button({
        midiIn: [[INPUT.browseClick.noteOn, INPUT.browseClick.controlNumber], [INPUT.browseClick.noteOff, INPUT.browseClick.controlNumber]],
        type: components.Button.prototype.types.toggle,
        unshift: function() {
            this.inKey = "quantize";
        },
        shift: function() {
            this.inKey = "keylock";
        },
    });

    this.beatloopSize = new components.Encoder({
        midiIn: [INPUT.gainLeft.controlChange, INPUT.gainLeft.controlNumber],
        input: function (channel, control, value) {
            if (value === ENCODER_RIGHT) {
                this.inSetParameter(this.inGetParameter() * 2);
            } else if (value === ENCODER_LEFT) {
                this.inSetParameter(this.inGetParameter() / 2);
            }
        },
        inKey: "beatloop_size",
    });

    this.beatjumpSize = new components.Encoder({
        midiIn: [INPUT.gainRight.controlChange, INPUT.gainRight.controlNumber],
        input: function (channel, control, value) {
            if (value === ENCODER_RIGHT) {
                this.inSetParameter(this.inGetParameter() * 2);
            } else if (value === ENCODER_LEFT) {
                this.inSetParameter(this.inGetParameter() / 2);
            }
        },
        inKey: "beatjump_size",
    });

    this.jumpBackButton = new components.Button({
        midiIn: [[INPUT.loadLeft.noteOn, INPUT.loadLeft.controlNumber], [INPUT.loadLeft.noteOff, INPUT.loadLeft.controlNumber]],
        inKey: 'beatjump_backward',
    });

    this.jumpFowardButton = new components.Button({
        midiIn: [[INPUT.loadRight.noteOn, INPUT.loadRight.controlNumber], [INPUT.loadRight.noteOff, INPUT.loadRight.controlNumber]],
        inKey: 'beatjump_forward',
    });

    this.loopActivate= new components.Button({
        midiIn: [[INPUT.syncLeft.noteOn, INPUT.syncLeft.controlNumber], [INPUT.syncLeft.noteOff, INPUT.syncLeft.controlNumber]],
        inKey: "beatloop_activate",
    });

    this.reloop = new components.Button({
        midiIn: [[INPUT.syncRight.noteOn, INPUT.syncRight.controlNumber], [INPUT.syncRight.noteOff, INPUT.syncRight.controlNumber]],
        inKey: "reloop_toggle",
    });

    this.loopIn= new components.Button({
        midiIn: [[INPUT.cueLeft.noteOn, INPUT.cueLeft.controlNumber], [INPUT.cueLeft.noteOff, INPUT.cueLeft.controlNumber]],
        inKey: "loop_in",
    });

    this.loopOut = new components.Button({
        midiIn: [[INPUT.cueRight.noteOn, INPUT.cueRight.controlNumber], [INPUT.cueRight.noteOff, INPUT.cueRight.controlNumber]],
        inKey: "loop_out"
    });

    this.rateTempDown = new components.Button({
        midiIn: [[INPUT.playLeft.noteOn, INPUT.playLeft.controlNumber], [INPUT.playLeft.noteOff, INPUT.playLeft.controlNumber]],
        unshift: function() {
            this.inKey = "rate_temp_down";
        },
        shift: function() {
            this.inKey = "rate_temp_down_small";
        }
    });

    this.rateTempUp = new components.Button({
        midiIn: [[INPUT.playRight.noteOn, INPUT.playRight.controlNumber], [INPUT.playRight.noteOff, INPUT.playRight.controlNumber]],
         unshift: function() {
            this.inKey = "rate_temp_up";
        },
        shift: function() {
            this.inKey = "rate_temp_up_small";
        }
    });

    // Connect all components of this deck to the same control group.
    this.reconnectComponents(function (component) {
        if (component.group === undefined) {
            component.group = this.currentDeck;
        }
    });
};

AMXFV.DeckExtras.prototype = new components.Deck([])

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*                      Custom components                           *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

/**
 * Shift Button
 *
 * Observer Subject where every component or collection of components
 * (component container) can subscribe to. This observer subject
 * notifies its subscribers by calling the shift and unshift methods.
 *
 * At initialisation create an object e.g.
 * MyController.shiftButton = new AMXFV.ShiftButton();
 *
 * Then register a separate component like a button or a
 * component container with multiple components, like a deck.
 * MyController.shiftButton->registerComponentContainer(MyController.Deck)
 *
 * @param options array
 * Midi components options array, see midi-components-0.0.js
 */
AMXFV.ShiftButton = (function() {

    let componentCollection = [];
    function ShiftButton(options) {
        components.Button.call(this, options);

        this.registerComponent = function (component) {
            if (component instanceof components.Component || component instanceof components.ComponentContainer) {
                componentCollection.push(component);
            }
        };

        this.input = function (channel, control, value) {
            this.action = 'unshift';
            if (value === VALUE_ON) {
                this.action = 'shift';
            }
            notifySubscribers(this.action, componentCollection);
        };
    }

    function notifySubscribers(action, subscribers) {
        subscribers.forEach(function (component) {
            component[action]();
        });
    }

    ShiftButton.prototype = Object.create(components.Button.prototype);
    return ShiftButton;
}());

/**
 * Layer Button
 *
 * Each instantiation of the layer button represents one layer, e.g. a layer for one deck.
 *
 * Register as default layer all the component containers that are replaced by the layer.
 * MyController.layerButton->registerComponentContainer(MyController.Deck)
 *
 * Register as layer all the component containers that should be used when the layer button is pressed.
 *
 * The layer is only active as long as the layer button is pressed, when releasing the button the mapping
 * is switched back to the default layer.
 *
 * @param options array
 * Midi components options array, see midi-components-0.0.js
 */
AMXFV.LayerButton = (function () {

    function LayerButton(options) {
        components.Button.call(this, options)

        this.defaultLayer = [];
        this.switchLayer = [];

        this.addDefaultLayer = (function (defaultLayer){
            for (let container of defaultLayer) {
                this.addDefaultLayerContainer(container);
            }
        }).bind(this);

        this.addDefaultLayerContainer = (function (component) {
            if (component instanceof components.ComponentContainer) {
                this.defaultLayer.push(component);
            }
        }).bind(this);

        this.addSwitchLayerContainer = (function (component) {
            if (component instanceof components.ComponentContainer) {
                this.switchLayer.push(component);
            }
            disconnectLayer(this.switchLayer);
        }).bind(this);


        this.input = function (channel, control, value) {
            if (value === VALUE_ON) {
                disconnectLayer(this.defaultLayer);
                connectLayer(this.switchLayer);
            } else if (value === VALUE_OFF) {
                disconnectLayer(this.switchLayer);
                connectLayer(this.defaultLayer);
            }
        };
    }

    function disconnectLayer(layer){
        layer.forEach(function (componentContainer) {
            disconnectComponentContainer(componentContainer)
        });
    }
    function disconnectComponentContainer(componentContainer) {
        componentContainer.forEachComponent(function (component) {
            if (typeof component.disconnect === "function") {
                component.disconnect();
            }
        });
    }

    function connectLayer(layer) {
        layer.forEach(function (componentContainer) {
            connectComponentContainer(componentContainer)
        });
    }
    function connectComponentContainer(componentContainer) {
        componentContainer.forEachComponent(function (component) {
            if (typeof component.connect === "function") {
                component.connect();
                // component.trigger();
            }
        });
    }

    LayerButton.prototype = Object.create(components.Button.prototype);
    return LayerButton;
}());

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*     Output methods for unbuffered use (without JS components)    *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

AMXFV.vuMeterUpdateLine = function(value, group) {
    let channelMapping = AMXFV.getMappingForGroup(group);
    AMXFV.vuMeterUpdate(CONTROL_CHANGE, channelMapping.getControl('vuMeter'), value)
};

AMXFV.vuMeterUpdateMaster = function(value, group, control) {
    const MASTER_OUTPUT = AMXFV.factory.getMidiMap('midiMapMaster').output;
    if (control === 'vu_meter_left') {
        AMXFV.vuMeterUpdate(CONTROL_CHANGE, MASTER_OUTPUT.vuMeterMasterL.controlNumber, value);
    }
    if (control === 'vu_meter_right') {
        AMXFV.vuMeterUpdate(CONTROL_CHANGE, MASTER_OUTPUT.vuMeterMasterR.controlNumber, value)
    }
};

AMXFV.vuMeterUpdate = function(statusByte, controlNumber, value) {
    let factor = 4.10;

    if (value > 0.99) {
        factor = 4.33;
    }

    midi.sendShortMsg(statusByte, controlNumber, value * factor ** 3);
};

////////////////////////////////////////////////////////////////////////
//*                                                                  *//
//*                      Helper functions                            *//
//*                                                                  *//
////////////////////////////////////////////////////////////////////////

AMXFV.getMappingForGroup = function(groupName){
    // @TODO for now a helper function.
    //   Would be nice to refactor all the mapping objects to a factory.
    //   And then that factory should provide different methods, for fetching
    //   the mapping, for instance by groupName.

    if(groupName === '[Channel1]') {
        return this.deckMappingList[0];
    }

    if(groupName === '[Channel2]') {
        return this.deckMappingList[1];
    }

}