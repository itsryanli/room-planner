// Works out the cameras in a Web Worker: with a photo that doesn't fit, it can take seconds on a phone.
//
// In:  { room, photos }    as judge() takes them
// Out: its answer
import { judge } from './guide.js';

onmessage = ({ data: { room, photos } }) => postMessage(judge(room, photos));
