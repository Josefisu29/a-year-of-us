import { useEffect, useRef, useState } from 'react';
import { ArrowUpFromLine, Copy, Link2, ShieldCheck, X } from 'lucide-react';

type Role = 'send' | 'receive';
type TransferState = 'idle' | 'signalling' | 'connecting' | 'connected' | 'sending' | 'receiving' | 'complete' | 'error';
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const CHUNK_SIZE = 64 * 1024;

function waitForIceGathering(peer: RTCPeerConnection, timeoutMs = 12_000): Promise<void> {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => { window.clearTimeout(timer); peer.removeEventListener('icegatheringstatechange', onChange); resolve(); };
    const onChange = () => { if (peer.iceGatheringState === 'complete') finish(); };
    const timer = window.setTimeout(finish, timeoutMs);
    peer.addEventListener('icegatheringstatechange', onChange);
  });
}

function downloadReceivedFile(name: string, type: string, chunks: ArrayBuffer[]) {
  const blob = new Blob(chunks, { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 160) || 'transferred-file.bin';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function DirectTransfer() {
  const [role, setRole] = useState<Role>('send');
  const [signalText, setSignalText] = useState('');
  const [state, setState] = useState<TransferState>('idle');
  const [message, setMessage] = useState('Choose whether this device will send or receive a file.');
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [usePublicStun, setUsePublicStun] = useState(false);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const chunksRef = useRef<ArrayBuffer[]>([]);
  const receivedBytesRef = useRef(0);
  const receiveMetaRef = useRef<{ name: string; type: string; size: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef<TransferState>('idle');

  const updateTransferState = (next: TransferState) => {
    stateRef.current = next;
    setState(next);
  };

  const closeConnection = () => {
    try { channelRef.current?.close(); } catch { /* Already closed. */ }
    try { peerRef.current?.close(); } catch { /* Already closed. */ }
    channelRef.current = null;
    peerRef.current = null;
    chunksRef.current = [];
    receivedBytesRef.current = 0;
    receiveMetaRef.current = null;
    setProgress(0);
    updateTransferState('idle');
    setMessage('Connection closed. Your files remain on their respective devices.');
  };

  useEffect(() => () => {
    try { channelRef.current?.close(); } catch { /* unmount cleanup */ }
    try { peerRef.current?.close(); } catch { /* unmount cleanup */ }
  }, []);

  const attachChannel = (channel: RTCDataChannel) => {
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = 512 * 1024;
    channelRef.current = channel;
    channel.onopen = () => { updateTransferState('connected'); setMessage('Direct encrypted channel connected. Select a file to send.'); };
    channel.onclose = () => { if (stateRef.current !== 'complete') setMessage('The direct connection closed.'); };
    channel.onerror = () => { updateTransferState('error'); setMessage('The data channel encountered an error. Try a new connection or use encrypted file exchange.'); };
    channel.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') {
        try {
          const packet = JSON.parse(event.data) as Record<string, unknown>;
          if (packet.kind === 'file-start' && typeof packet.name === 'string' && typeof packet.size === 'number' && packet.size >= 0 && packet.size <= MAX_FILE_SIZE) {
            receiveMetaRef.current = { name: packet.name.slice(0, 160), type: typeof packet.type === 'string' ? packet.type.slice(0, 120) : 'application/octet-stream', size: packet.size };
            chunksRef.current = [];
            receivedBytesRef.current = 0;
            setFileName(packet.name.slice(0, 160)); setProgress(0); updateTransferState('receiving');
            setMessage(`Receiving ${packet.name.slice(0, 160)}…`);
          } else if (packet.kind === 'file-end') {
            const meta = receiveMetaRef.current;
            if (!meta || receivedBytesRef.current !== meta.size) throw new Error('The received file size does not match the transfer manifest.');
            downloadReceivedFile(meta.name, meta.type, chunksRef.current);
            setProgress(100); updateTransferState('complete'); setMessage(`${meta.name} received. Import it through the relevant A Year of Us screen if it is a backup or Circle package.`);
            chunksRef.current = []; receiveMetaRef.current = null;
          }
        } catch (error) {
          updateTransferState('error'); setMessage(error instanceof Error ? error.message : 'Could not read the transfer message.');
        }
        return;
      }
      const buffer = event.data instanceof ArrayBuffer ? event.data : null;
      const meta = receiveMetaRef.current;
      if (!buffer || !meta) return;
      receivedBytesRef.current += buffer.byteLength;
      if (receivedBytesRef.current > meta.size || receivedBytesRef.current > MAX_FILE_SIZE) {
        channel.close(); updateTransferState('error'); setMessage('The incoming transfer exceeded its declared size and was stopped.'); return;
      }
      chunksRef.current.push(buffer);
      setProgress(Math.min(100, Math.round((receivedBytesRef.current / Math.max(meta.size, 1)) * 100)));
    };
  };

  const makePeer = () => {
    if (!('RTCPeerConnection' in window)) throw new Error('This browser does not support direct WebRTC transfers. Use encrypted file export and import instead.');
    const peer = new RTCPeerConnection({ iceServers: usePublicStun ? [{ urls: 'stun:stun.l.google.com:19302' }] : [] });
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') { setState('connected'); setMessage('Direct encrypted channel connected.'); }
      if (peer.connectionState === 'failed' || peer.connectionState === 'disconnected') { setState('error'); setMessage('The network could not establish or maintain a direct path. Try both devices on the same Wi-Fi or use file exchange.'); }
    };
    peerRef.current = peer;
    return peer;
  };

  const createOffer = async () => {
    setBusy(true);
    try {
      closeConnection();
      const peer = makePeer();
      const channel = peer.createDataChannel('ayou-file-transfer', { ordered: true });
      attachChannel(channel);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      setState('signalling'); setMessage('Preparing connection offer…');
      await waitForIceGathering(peer);
      if (!peer.localDescription) throw new Error('The browser did not create a connection offer.');
      setSignalText(JSON.stringify(peer.localDescription));
      setRole('send'); setMessage('Send this offer text to the receiving device using any separate messaging method. The offer contains connection metadata, not your files.');
    } catch (error) { setState('error'); setMessage(error instanceof Error ? error.message : 'Could not create a connection offer.'); }
    finally { setBusy(false); }
  };

  const createAnswer = async () => {
    setBusy(true);
    try {
      closeConnection();
      const offer = JSON.parse(signalText) as RTCSessionDescriptionInit;
      if (offer.type !== 'offer' || typeof offer.sdp !== 'string' || offer.sdp.length > 200_000) throw new Error('Paste a valid connection offer from the sending device.');
      const peer = makePeer();
      peer.ondatachannel = event => attachChannel(event.channel);
      await peer.setRemoteDescription(offer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      setState('signalling'); setMessage('Preparing connection response…');
      await waitForIceGathering(peer);
      if (!peer.localDescription) throw new Error('The browser did not create a connection response.');
      setSignalText(JSON.stringify(peer.localDescription));
      setRole('receive'); setMessage('Send this response text back to the sending device. The direct channel will open once they apply it.');
    } catch (error) { setState('error'); setMessage(error instanceof Error ? error.message : 'Could not create a connection response.'); }
    finally { setBusy(false); }
  };

  const applyAnswer = async () => {
    setBusy(true);
    try {
      const answer = JSON.parse(signalText) as RTCSessionDescriptionInit;
      if (answer.type !== 'answer' || typeof answer.sdp !== 'string' || answer.sdp.length > 200_000) throw new Error('Paste the connection response from the receiving device.');
      if (!peerRef.current) throw new Error('Create a connection offer on this device first.');
      await peerRef.current.setRemoteDescription(answer);
      setState('connecting'); setMessage('Connection response applied. Waiting for the direct channel…');
    } catch (error) { setState('error'); setMessage(error instanceof Error ? error.message : 'Could not apply the connection response.'); }
    finally { setBusy(false); }
  };

  const sendFile = async () => {
    const channel = channelRef.current;
    if (!selectedFile || !channel || channel.readyState !== 'open') return setMessage('Connect to the receiving device before selecting a file to send.');
    if (selectedFile.size > MAX_FILE_SIZE) return setMessage('Choose a file no larger than 100 MB. For larger collections, export a collection in smaller packages.');
    setBusy(true); updateTransferState('sending'); setFileName(selectedFile.name); setProgress(0);
    try {
      channel.send(JSON.stringify({ kind: 'file-start', name: selectedFile.name, type: selectedFile.type, size: selectedFile.size }));
      const totalSize = selectedFile.size;
      for (let offset = 0; offset < totalSize; offset += CHUNK_SIZE) {
        if (channel.readyState !== 'open') throw new Error('The direct connection closed during the transfer.');
        while (channel.bufferedAmount > 1024 * 1024) {
          await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(() => { channel.removeEventListener('bufferedamountlow', onLow); reject(new Error('The transfer stalled.')); }, 20_000);
            const onLow = () => { window.clearTimeout(timeout); resolve(); };
            channel.addEventListener('bufferedamountlow', onLow, { once: true });
          });
        }
        const chunk = await selectedFile.slice(offset, Math.min(offset + CHUNK_SIZE, totalSize)).arrayBuffer();
        channel.send(chunk);
        setProgress(Math.min(99, Math.round(((offset + chunk.byteLength) / Math.max(totalSize, 1)) * 100)));
      }
      channel.send(JSON.stringify({ kind: 'file-end' }));
      setProgress(100); updateTransferState('complete'); setMessage(`${selectedFile.name} was sent over the direct encrypted channel.`);
    } catch (error) { updateTransferState('error'); setMessage(error instanceof Error ? error.message : 'The file could not be sent.'); }
    finally { setBusy(false); }
  };

  const copySignal = async () => {
    try { await navigator.clipboard.writeText(signalText); setMessage('Connection text copied. Send it to the other device through a separate app.'); }
    catch { setMessage('Clipboard access is unavailable. Select and copy the connection text manually.'); }
  };

  return <section className="direct-transfer-panel">
    <div className="module-heading"><div><span className="eyebrow-small">NO APP SERVER · OPTIONAL DIRECT CONNECTION</span><h3>Device-to-device transfer</h3><p>Exchange an offer and response manually, then transfer a file directly over an encrypted WebRTC data channel.</p></div><span className="transfer-security"><ShieldCheck size={15}/> DTLS encrypted</span></div>
    <div className="transfer-role-switch"><button className={role === 'send' ? 'selected' : ''} onClick={() => { setRole('send'); setSignalText(''); }}>This device sends</button><button className={role === 'receive' ? 'selected' : ''} onClick={() => { setRole('receive'); setSignalText(''); }}>This device receives</button></div>
    <label className="check-row direct-transfer-stun"><input type="checkbox" checked={usePublicStun} disabled={Boolean(peerRef.current)} onChange={event => setUsePublicStun(event.target.checked)}/> Use optional public STUN discovery for different networks <small>{usePublicStun ? 'Connection metadata is sent to a public STUN service; file contents remain on the direct encrypted data channel.' : 'Off: no ICE server is contacted. Best chance is when both devices share the same local network.'}</small></label>
    <div className="transfer-steps">
      {role === 'send' ? <>
        <div className="transfer-step"><span>1</span><div><strong>Create an offer</strong><small>Generate connection information and send it to the other person.</small></div><button className="btn btn-outline" disabled={busy} onClick={() => void createOffer()}><Link2 size={14}/> Create offer</button></div>
        <div className="transfer-step"><span>2</span><div><strong>Apply their response</strong><small>Paste the response text returned by the receiving device.</small></div></div>
        <textarea aria-label="Connection response" rows={4} value={signalText} onChange={event => setSignalText(event.target.value)} placeholder="Paste the receiving device's response here…" spellCheck={false}/>
        <button className="btn btn-dark" disabled={busy || !signalText.trim() || !peerRef.current} onClick={() => void applyAnswer()}>Connect to receiving device</button>
      </> : <>
        <div className="transfer-step"><span>1</span><div><strong>Paste the sender's offer</strong><small>Receive the connection text separately, then paste it here.</small></div></div>
        <textarea aria-label="Connection offer" rows={4} value={signalText} onChange={event => setSignalText(event.target.value)} placeholder="Paste the sender's offer here…" spellCheck={false}/>
        <div className="transfer-step"><span>2</span><div><strong>Create your response</strong><small>Send the generated response back to the sender.</small></div><button className="btn btn-outline" disabled={busy || !signalText.trim()} onClick={() => void createAnswer()}>Create response</button></div>
      </>}
      {signalText && <button className="text-button" onClick={() => void copySignal()}><Copy size={13}/> Copy connection text</button>}
    </div>
    <div className="transfer-status" role="status"><span className={`transfer-status-dot ${state === 'error' ? 'error' : state === 'connected' || state === 'complete' ? 'ready' : ''}`}/><div><strong>{state === 'idle' ? 'Not connected' : state === 'complete' ? 'Transfer complete' : state.replace('-', ' ')}</strong><p>{message}</p></div></div>
    {(state === 'connected' || state === 'complete' || state === 'sending') && role === 'send' && <div className="transfer-send-box"><input ref={fileInputRef} type="file" hidden onChange={event => setSelectedFile(event.target.files?.[0] || null)}/><button className="btn btn-outline" onClick={() => fileInputRef.current?.click()}><ArrowUpFromLine size={14}/> Choose file</button><span>{selectedFile ? `${selectedFile.name} · ${(selectedFile.size / 1024 / 1024).toFixed(1)} MB` : 'Any file up to 100 MB'}</span><button className="btn btn-dark" disabled={!selectedFile || busy || state === 'sending'} onClick={() => void sendFile()}>Send file</button></div>}
    {(state === 'sending' || state === 'receiving' || state === 'complete') && <div className="transfer-progress"><div><span>{fileName || 'File transfer'}</span><strong>{progress}%</strong></div><div className="transfer-progress-track"><span style={{ width: `${progress}%` }}/></div></div>}
    <div className="transfer-footer"><p><strong>Important:</strong> The file travels directly between browsers using WebRTC DTLS encryption. Public STUN discovery is optional and off by default; without it, direct connections are most likely when both devices share a local network. Enabling STUN shares connection metadata with the selected public STUN provider. This build has no TURN relay, so many cross-network paths may fail. Use encrypted file export and import as the reliable fallback.</p><button className="btn btn-outline" onClick={closeConnection}><X size={14}/> Close connection</button></div>
  </section>;
}
