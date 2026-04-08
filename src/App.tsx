import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Download, Play, Square, Settings2, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';

export default function App() {
  const [useLower, setUseLower] = useState(true);
  const [useUpper, setUseUpper] = useState(true);
  const [useNumbers, setUseNumbers] = useState(true);
  const [useCommon, setUseCommon] = useState(false);
  const [useAll, setUseAll] = useState(false);
  const [useCustom, setUseCustom] = useState(false);
  const [customCharset, setCustomCharset] = useState('');
  
  const [length, setLength] = useState(8);
  const [count, setCount] = useState(100000);
  const [checkDuplicates, setCheckDuplicates] = useState(false);
  const [generateAll, setGenerateAll] = useState(false);
  const [format, setFormat] = useState('$p');

  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
      }
      if (resultUrl) {
        URL.revokeObjectURL(resultUrl);
      }
    };
  }, [resultUrl]);

  const charsetSize = useMemo(() => {
    if (useCustom) return new Set(customCharset.split('')).size;
    if (useAll) return 95;
    let size = 0;
    if (useLower) size += 26;
    if (useUpper) size += 26;
    if (useNumbers) size += 10;
    if (useCommon) size += 6;
    return size;
  }, [useLower, useUpper, useNumbers, useCommon, useAll, useCustom, customCharset]);

  const combinations = useMemo(() => {
    if (charsetSize === 0) return 0;
    return Math.pow(charsetSize, length);
  }, [charsetSize, length]);

  const handleGenerate = async () => {
    if (isGenerating) {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      setIsGenerating(false);
      return;
    }

    if (!useLower && !useUpper && !useNumbers && !useCommon && !useAll && !useCustom) {
      setError('You must select at least one charset');
      return;
    }

    if (useCustom && customCharset.length < 3) {
      setError('Your custom charset must contain at least 3 symbols');
      return;
    }

    if (generateAll && combinations === Infinity) {
      setError(`Cannot generate all combinations. The total is mathematically infinite (exceeds JavaScript number limits).`);
      return;
    }

    if (!generateAll && checkDuplicates && combinations < count) {
      const formattedCombos = combinations > 1e15 ? combinations.toExponential(2) : combinations.toLocaleString();
      setError(`Cannot generate ${count.toLocaleString()} unique words. Only ${formattedCombos} combinations exist.`);
      return;
    }

    let streamMode = false;
    let writableStream: any = null;

    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: 'wordlist.txt',
          types: [{
            description: 'Text Files',
            accept: { 'text/plain': ['.txt'] },
          }],
        });
        writableStream = await handle.createWritable();
        streamMode = true;
      } catch (err: any) {
        if (err.name === 'AbortError') {
          return; // User cancelled the save dialog
        }
        console.warn('showSaveFilePicker failed, falling back to Blob:', err);
      }
    }

    setError('');
    setProgress(0);
    setTotal(generateAll ? combinations : count);
    setIsGenerating(true);
    
    if (resultUrl && resultUrl !== 'saved') {
      URL.revokeObjectURL(resultUrl);
    }
    setResultUrl(null);

    workerRef.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    
    workerRef.current.onmessage = async (e) => {
      const { type } = e.data;
      if (type === 'progress') {
        setProgress(e.data.progress);
      } else if (type === 'chunk') {
        if (writableStream) {
          try {
            await writableStream.write(e.data.chunk);
            workerRef.current?.postMessage({ type: 'ack' });
          } catch (err: any) {
            setError(`Error writing to file: ${err.message}`);
            setIsGenerating(false);
            workerRef.current?.terminate();
            workerRef.current = null;
          }
        }
      } else if (type === 'done') {
        if (writableStream) {
          await writableStream.close();
          setResultUrl('saved');
        } else {
          const url = URL.createObjectURL(e.data.blob);
          setResultUrl(url);
        }
        setIsGenerating(false);
        workerRef.current?.terminate();
        workerRef.current = null;
      } else if (type === 'error') {
        if (writableStream) {
          await writableStream.abort();
        }
        setError(e.data.message);
        setIsGenerating(false);
        workerRef.current?.terminate();
        workerRef.current = null;
      }
    };

    workerRef.current.postMessage({
      useLower,
      useUpper,
      useNumbers,
      useCommon,
      useAll,
      useCustom,
      customCharset,
      length,
      count: generateAll ? combinations : count,
      checkDuplicates: generateAll ? false : checkDuplicates,
      format,
      generateAll,
      streamMode
    });
  };

  const isCharsetDisabled = useAll || useCustom;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 sm:px-6 lg:px-8 font-sans text-gray-900">
      <div className="max-w-3xl mx-auto space-y-6">
        
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center space-x-3 mb-2">
            <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
              <Settings2 size={24} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Random Wordlist Generator</h1>
          </div>
          <p className="text-gray-500">Generate random wordlists to test your password security.</p>
        </div>

        {error && (
          <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-lg flex items-start space-x-3">
            <AlertCircle className="text-red-500 mt-0.5" size={20} />
            <p className="text-red-700">{error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-6">
            <h2 className="text-lg font-semibold flex items-center border-b pb-2">
              <FileText size={18} className="mr-2 text-gray-500" />
              Character Set
            </h2>
            
            <div className="space-y-3">
              <label className="flex items-center space-x-3">
                <input type="checkbox" checked={useLower} disabled={isCharsetDisabled} onChange={(e) => setUseLower(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                <span className={`text-sm ${isCharsetDisabled ? 'text-gray-400' : 'text-gray-700'}`}>a-z (Lowercase)</span>
              </label>
              <label className="flex items-center space-x-3">
                <input type="checkbox" checked={useUpper} disabled={isCharsetDisabled} onChange={(e) => setUseUpper(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                <span className={`text-sm ${isCharsetDisabled ? 'text-gray-400' : 'text-gray-700'}`}>A-Z (Uppercase)</span>
              </label>
              <label className="flex items-center space-x-3">
                <input type="checkbox" checked={useNumbers} disabled={isCharsetDisabled} onChange={(e) => setUseNumbers(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                <span className={`text-sm ${isCharsetDisabled ? 'text-gray-400' : 'text-gray-700'}`}>0-9 (Numbers)</span>
              </label>
              <label className="flex items-center space-x-3">
                <input type="checkbox" checked={useCommon} disabled={isCharsetDisabled} onChange={(e) => setUseCommon(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                <span className={`text-sm ${isCharsetDisabled ? 'text-gray-400' : 'text-gray-700'}`}>Common specials ( -_@?!)</span>
              </label>
              
              <div className="pt-2 border-t mt-2">
                <label className="flex items-center space-x-3">
                  <input type="checkbox" checked={useAll} disabled={useCustom} onChange={(e) => setUseAll(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                  <span className={`text-sm font-medium ${useCustom ? 'text-gray-400' : 'text-gray-900'}`}>All printable set</span>
                </label>
              </div>

              <div className="pt-2 border-t mt-2 space-y-3">
                <label className="flex items-center space-x-3">
                  <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500" />
                  <span className="text-sm font-medium text-gray-900">Custom charset</span>
                </label>
                <input 
                  type="text" 
                  disabled={!useCustom}
                  value={customCharset}
                  onChange={(e) => setCustomCharset(e.target.value)}
                  placeholder="Enter custom characters..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-500 sm:text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-4">
              <h2 className="text-lg font-semibold flex items-center border-b pb-2">
                <Settings2 size={18} className="mr-2 text-gray-500" />
                Settings
              </h2>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Password length</label>
                <input 
                  type="number" 
                  min={1} 
                  max={256}
                  value={length}
                  onChange={(e) => setLength(parseInt(e.target.value) || 8)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Number of passwords</label>
                <input 
                  type="number" 
                  min={1} 
                  value={generateAll ? (combinations === Infinity ? '' : combinations) : count}
                  disabled={generateAll}
                  onChange={(e) => setCount(parseInt(e.target.value) || 1)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm disabled:bg-gray-100 disabled:text-gray-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Line Format</label>
                <input 
                  type="text" 
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  placeholder="$p"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm font-mono"
                />
                <div className="text-xs text-gray-500 mt-2 space-y-1">
                  <p>Tags:</p>
                  <ul className="list-disc list-inside pl-1 space-y-0.5">
                    <li><code className="bg-gray-100 px-1 rounded text-gray-700">$p</code> Insert the password itself</li>
                    <li><code className="bg-gray-100 px-1 rounded text-gray-700">$n</code> Insert the number (decimal)</li>
                    <li><code className="bg-gray-100 px-1 rounded text-gray-700">$x</code> Insert the number (hex lower)</li>
                    <li><code className="bg-gray-100 px-1 rounded text-gray-700">$X</code> Insert the number (hex upper)</li>
                  </ul>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <label className="flex items-center space-x-3">
                  <input type="checkbox" checked={generateAll} onChange={(e) => setGenerateAll(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500" />
                  <span className="text-sm font-medium text-gray-900">Generate ALL combinations (Exhaustive)</span>
                </label>

                <label className="flex items-center space-x-3">
                  <input type="checkbox" checked={checkDuplicates && !generateAll} disabled={generateAll} onChange={(e) => setCheckDuplicates(e.target.checked)} className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50" />
                  <span className={`text-sm ${generateAll ? 'text-gray-400' : 'text-gray-700'}`}>Check for duplicates</span>
                </label>
              </div>

              <div className="pt-4 border-t mt-4">
                <div className="flex justify-between text-sm text-gray-600 mb-1">
                  <span>Possible Combinations:</span>
                  <span className="font-mono font-medium">
                    {combinations === Infinity ? 'Infinity' : combinations > 1e15 ? combinations.toExponential(2) : combinations.toLocaleString()}
                  </span>
                </div>
                {!generateAll && checkDuplicates && combinations < count && (
                  <p className="text-xs text-red-500 mt-1 flex items-start">
                    <AlertCircle size={14} className="mr-1 mt-0.5 shrink-0" />
                    Warning: Requested count exceeds possible unique combinations.
                  </p>
                )}
                {generateAll && combinations === Infinity && (
                  <p className="text-xs text-red-500 mt-1 flex items-start">
                    <AlertCircle size={14} className="mr-1 mt-0.5 shrink-0" />
                    Warning: Total is mathematically infinite.
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 space-y-4">
              <button
                onClick={handleGenerate}
                disabled={generateAll && combinations === Infinity}
                className={`w-full flex items-center justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-offset-2 transition-colors ${
                  (generateAll && combinations === Infinity)
                    ? 'bg-gray-400 cursor-not-allowed'
                    : isGenerating 
                      ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500' 
                      : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500'
                }`}
              >
                {isGenerating ? (
                  <>
                    <Square size={18} className="mr-2" />
                    Stop Generation
                  </>
                ) : (
                  <>
                    <Play size={18} className="mr-2" />
                    {(generateAll && combinations === Infinity) ? 'Limit Exceeded' : 'Generate Wordlist'}
                  </>
                )}
              </button>

              {(isGenerating || progress > 0) && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm text-gray-600">
                    <span>Progress</span>
                    <span>{progress.toLocaleString()} / {total.toLocaleString()}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2.5">
                    <div 
                      className="bg-blue-600 h-2.5 rounded-full transition-all duration-300" 
                      style={{ width: `${total > 0 ? (progress / total) * 100 : 0}%` }}
                    ></div>
                  </div>
                </div>
              )}

              {resultUrl && !isGenerating && (
                <div className="pt-4 border-t flex flex-col items-center space-y-3">
                  <div className="flex items-center text-green-600 space-x-2">
                    <CheckCircle2 size={20} />
                    <span className="font-medium">Generation Complete!</span>
                  </div>
                  {resultUrl === 'saved' ? (
                    <div className="w-full flex items-center justify-center py-2.5 px-4 border border-green-300 rounded-lg shadow-sm text-sm font-medium text-green-700 bg-green-50">
                      <Download size={18} className="mr-2" />
                      File Saved Successfully!
                    </div>
                  ) : (
                    <a
                      href={resultUrl}
                      download="wordlist.txt"
                      className="w-full flex items-center justify-center py-2.5 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                    >
                      <Download size={18} className="mr-2" />
                      Download wordlist.txt
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
