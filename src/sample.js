/* The built-in text. It is also the explanation of why this reader exists. */
(function (root) {
  const title = 'The page you read without reading';
  const text = `You know the moment. Your eyes reach the bottom of the page and you realise that nothing on it went in. The words passed in front of you, one line after another, while you were busy replaying a conversation or planning dinner.

Psychologists call this mindless reading, and it is common. When researchers interrupt people in the middle of a text and ask where their attention is, roughly a third of the answers are "somewhere else". One research group puts the usual range at twenty to forty percent of the time spent reading.

The strange part is how long it takes to notice. People have been found to read on through as many as seventeen words of gibberish before they catch it. Your eyes do not stop when your mind leaves. They keep moving, and nothing tells you that you are gone.

That costs more than time. The more often readers drift, the less they understand of what they read, and you cannot repair a gap you do not know about. When you finally come back, you have no idea where you left. So you scroll up and hunt for the last sentence you remember, or you shrug and carry on with a hole in the argument.

Here is the useful fact. An attentive reader's pace follows the text. Long words, unfamiliar words and dense sentences take longer; short and simple ones go by quickly. When the mind wanders, that link weakens. People speed up, and their timing stops caring whether the words are easy or hard.

In 2011 three psychologists tested this with a simple setup in which readers pressed a key to see each next word. Whenever someone went through a difficult stretch in about half their usual time per word, the program guessed that they had drifted, and stopped to ask. Its guesses agreed with the readers' own reports 72 percent of the time, where chance would have managed 49.

Later systems used eye trackers and went a step further. When the tracker suspected a lapse, the software asked a question and invited the reader to go back. Under some conditions, the people who got these prompts understood the text better.

None of this reached ordinary readers, because nobody keeps an eye tracker on the sofa. And when researchers tried the timing idea on whole sentences and paragraphs, with one model for all readers, it beat chance only modestly.

This reader is a bet that two things change the odds. It learns the pace of one person, you, instead of an average over hundreds of strangers. And it does not need to be right every time, because all it does with a suspicion is ask.

So it works like this. You read one sentence at a time and tap to move on. It compares the time you took with the time that sentence should take you. When several sentences in a row stop fitting, it asks where your mind was. If you answer "somewhere else", it offers to take you back to the sentence where your pace first broke away.

It also asks at moments when nothing looks wrong. Those answers are the control: they show whether its suspicions mean anything for you. At the end you see both counts side by side.

It may not work. The signal could be too faint in one person's taps, or you may simply be skimming on purpose. The counts will tell you, and that result is worth having too.`;
  const api = { title, text };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SRSample = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
