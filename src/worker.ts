let ackResolve: (() => void) | null = null;

self.onmessage = async (e) => {
  if (e.data.type === 'ack') {
    if (ackResolve) {
      ackResolve();
      ackResolve = null;
    }
    return;
  }

  const {
    useLower,
    useUpper,
    useNumbers,
    useCommon,
    useAll,
    useCustom,
    customCharset,
    length,
    count,
    checkDuplicates,
    format,
    generateAll,
    streamMode
  } = e.data;

  let charset = '';

  if (useCustom) {
    charset = customCharset;
  } else if (useAll) {
    for (let i = 32; i <= 126; i++) {
      charset += String.fromCharCode(i);
    }
  } else {
    if (useLower) charset += 'abcdefghijklmnopqrstuvwxyz';
    if (useUpper) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (useNumbers) charset += '0123456789';
    if (useCommon) charset += ' -_@?!';
  }

  // Remove duplicates from charset
  charset = Array.from(new Set(charset.split(''))).join('');

  if (charset.length === 0) {
    self.postMessage({ type: 'error', message: 'No character set selected' });
    return;
  }

  const formatStr = format || '$p';
  const chunks: string[] = [];
  let currentChunk = '';
  const CHUNK_SIZE = 100000;

  const sendChunk = async (chunk: string) => {
    if (streamMode) {
      self.postMessage({ type: 'chunk', chunk });
      await new Promise<void>(resolve => { ackResolve = resolve; });
    } else {
      chunks.push(chunk);
    }
  };

  if (generateAll) {
    const totalCombos = Math.pow(charset.length, length);
    const indices = new Array(length).fill(0);
    const max = charset.length;
    let i = 0;

    while (true) {
      let word = '';
      for (let j = 0; j < length; j++) {
        word += charset[indices[j]];
      }

      const formattedWord = formatStr.replace(/\$(p|n|x|X)/g, (match: string, tag: string) => {
        if (tag === 'p') return word;
        if (tag === 'n') return (i + 1).toString();
        if (tag === 'x') return (i + 1).toString(16).toLowerCase();
        if (tag === 'X') return (i + 1).toString(16).toUpperCase();
        return match;
      });

      currentChunk += formattedWord + '\n';
      i++;

      if (i % CHUNK_SIZE === 0) {
        await sendChunk(currentChunk);
        currentChunk = '';
        self.postMessage({ type: 'progress', progress: i, total: totalCombos });
      }

      let k = length - 1;
      while (k >= 0) {
        indices[k]++;
        if (indices[k] === max) {
          indices[k] = 0;
          k--;
        } else {
          break;
        }
      }
      if (k < 0) {
        self.postMessage({ type: 'progress', progress: totalCombos, total: totalCombos });
        break;
      }
    }
  } else {
    const generated = new Set<string>();

    for (let i = 0; i < count; i++) {
      let word = '';
      let attempts = 0;
      do {
        word = '';
        for (let j = 0; j < length; j++) {
          word += charset[Math.floor(Math.random() * charset.length)];
        }
        attempts++;
        if (attempts > 1000) {
          self.postMessage({ type: 'error', message: 'Unable to generate unique words with given constraints. Try increasing length or charset size.' });
          return;
        }
      } while (checkDuplicates && generated.has(word));

      if (checkDuplicates) {
        generated.add(word);
        if (generated.size > 15000000) {
           self.postMessage({ type: 'error', message: 'Memory limit exceeded for duplicate checking. Please disable "Check for duplicates" for lists larger than 15 million.' });
           return;
        }
      }
      
      const formattedWord = formatStr.replace(/\$(p|n|x|X)/g, (match: string, tag: string) => {
        if (tag === 'p') return word;
        if (tag === 'n') return (i + 1).toString();
        if (tag === 'x') return (i + 1).toString(16).toLowerCase();
        if (tag === 'X') return (i + 1).toString(16).toUpperCase();
        return match;
      });

      currentChunk += formattedWord + '\n';
      
      if ((i + 1) % CHUNK_SIZE === 0) {
        await sendChunk(currentChunk);
        currentChunk = '';
        self.postMessage({ type: 'progress', progress: i + 1, total: count });
      }
    }
    self.postMessage({ type: 'progress', progress: count, total: count });
  }

  if (currentChunk) {
    await sendChunk(currentChunk);
  }
  
  if (streamMode) {
    self.postMessage({ type: 'done' });
  } else {
    const blob = new Blob(chunks, { type: 'text/plain' });
    self.postMessage({ type: 'done', blob });
  }
};
