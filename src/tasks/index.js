// The task rules (brief 5.7). Each is plain state with step(dt, snapshot): see Task.js for the shared contract.
//
//   HoldTapTask     hold one key, tap another N times; releasing the held key resets     the wardrobe door
//   AlternateTask   alternate keys; same key twice is a slip; optional held key, stages,  forcing the door, the crowd,
//                   a two-key finish, and cues at which another key must be held          hauling out, climbing
//   SequenceTask    press given keys in order, each within a time window                  fire door, loading the flare gun
//   RhythmTask      press a key inside a window around each beat                          hauling the rope
//   HoldReplyTask   hold one key throughout, answer each cue in time; extras; forbidden   holding the stairwell door
//   AimTask         a hold key steadies a sight, axes move it, the trigger needs a target firing the flares
//   TimedGrabTask   press while a moving target is within reach                           wreckage, rail, ladder
//   MorseTask       a short press is a dot, a long one a dash; a wrong mark resends the group   the wireless key
//   SprayTask       hold a stream on a wandering target until the meter fills              the fire hose
// The hand tasks (the mouse is a hand; from the second Chapter 2 on):
//   ReachTask       click the next hold of a climb; a bad one breaks; cling when told       the shaft ladder
//   StrikeTask      hold to wind a blow up, let go to land it on the mark                    the fire axe
//   GripTask        take hold with the button, haul in by stroking the mouse; never let go   the boy's hand, a bolt
//   CueTask         a ride: one answer to each thing that comes, on a timeline               the lift car
//   SwingTask       catch a swinging thing, pump it, let go at the far side                  the chandelier
//   FuseTask        click the right switches of a board; a wrong one springs back            the fuse board
//   TurnTask        hold the button and circle the mouse to wind something round             the aerial wire

export { Task, TASK_KEYS, KEY_ACTIONS, MAX_TASK_DT, IDLE, makeSnapshot, readInput, snapshot } from './Task.js';
export { HoldTapTask } from './HoldTapTask.js';
export { AlternateTask } from './AlternateTask.js';
export { SequenceTask } from './SequenceTask.js';
export { RhythmTask } from './RhythmTask.js';
export { HoldReplyTask } from './HoldReplyTask.js';
export { AimTask } from './AimTask.js';
export { TimedGrabTask } from './TimedGrabTask.js';
export { MorseTask, MORSE, toMorse } from './MorseTask.js';
export { SprayTask } from './SprayTask.js';
export { ReachTask } from './ReachTask.js';
export { StrikeTask } from './StrikeTask.js';
export { GripTask } from './GripTask.js';
export { CueTask } from './CueTask.js';
export { SwingTask } from './SwingTask.js';
export { FuseTask } from './FuseTask.js';
export { TurnTask } from './TurnTask.js';
