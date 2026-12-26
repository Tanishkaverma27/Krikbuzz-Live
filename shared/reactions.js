// Closed vocabulary: never interpolate unreviewed text into a reaction.
export const reactions=['Hi!','Great shot!','What a catch!','Go India!','Go Australia!','👏','🔥']
export function reactionFor(text){
  const key=text.trim().toLowerCase().replace(/!+$/,'')
  if(/^(?:hi{1,4}|hey|hel{1,2}o{1,3})$/.test(key)) return reactions[0]
  return reactions.find(label=>label.toLowerCase().replace(/!$/,'')===key)
}
