import { useState, useRef, useEffect } from 'react'

function getErrorMessage(err) {
  if (!err) return ''
  if (typeof err === 'string') return err
  if (err.name === 'NotAllowedError') {
    return 'カメラへのアクセスが拒否されました。ブラウザやOSの設定でカメラの使用を許可してください。'
  }
  if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
    return 'カメラが見つかりません。端末にカメラが接続されているか確認してください。'
  }
  if (err.name === 'NotReadableError') {
    return 'カメラが他のアプリで使用中です。すべてのカメラアプリを閉じてから再度お試しください。'
  }
  if (err.name === 'AbortError') {
    return 'カメラの初期化が中断されました。'
  }
  return 'カメラの利用中にエラーが発生しました。'
}

function selectSupportedMimeType() {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ]
  for (const type of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(type)) {
      return type
    }
  }
  // fallback: let MediaRecorder decide
  return ''
}

function App() {
  const [isRecording, setIsRecording] = useState(false)
  const [hasPermission, setHasPermission] = useState(null)
  const [error, setError] = useState('')
  const [recordedBlobs, setRecordedBlobs] = useState([])
  const [currentBlob, setCurrentBlob] = useState(null)
  const [isCameraReady, setIsCameraReady] = useState(false)

  const videoRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])

  // カメラ初期化
  useEffect(() => {
    let ignore = false
    const init = async () => {
      setError('')
      setIsCameraReady(false)
      // try environment, fallback to user
      let triedUser = false
      let stream = null
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            facingMode: { ideal: 'environment' }
          },
          audio: false
        })
      } catch (err) {
        // fallback to user camera if environment fails
        if (!triedUser) {
          triedUser = true
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                width: { ideal: 1920 },
                height: { ideal: 1080 },
                facingMode: { ideal: 'user' }
              },
              audio: false
            })
          } catch (err2) {
            if (!ignore) {
              setHasPermission(false)
              setError(getErrorMessage(err2))
            }
            return
          }
        } else {
          if (!ignore) {
            setHasPermission(false)
            setError(getErrorMessage(err))
          }
          return
        }
      }
      if (!ignore) {
        streamRef.current = stream
        setHasPermission(true)
        setError('')
        setIsCameraReady(true)
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      }
    }
    init()
    return () => {
      ignore = true
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }
      if (mediaRecorderRef.current) {
        mediaRecorderRef.current = null
      }
    }
  }, [])

  // 録画開始
  const handleStart = () => {
    setError('')
    setCurrentBlob(null)
    if (!streamRef.current) {
      setError('カメラが利用できません')
      return
    }
    const mimeType = selectSupportedMimeType()
    let options = {}
    if (mimeType) options.mimeType = mimeType
    options.videoBitsPerSecond = 2500000
    let recorder
    try {
      recorder = new MediaRecorder(streamRef.current, options)
    } catch (err) {
      setError('録画機能がサポートされていません')
      return
    }
    chunksRef.current = []
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data)
      }
    }
    recorder.onerror = (e) => {
      setError('録画中にエラーが発生しました')
    }
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' })
      setCurrentBlob(blob)
      setRecordedBlobs(prev => [...prev, blob])
      // カメラ解放
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
        streamRef.current = null
      }
      setIsCameraReady(false)
    }
    mediaRecorderRef.current = recorder
    recorder.start()
    setIsRecording(true)
  }

  // 録画停止
  const handleStop = () => {
    if (mediaRecorderRef.current && isRecording) {
      try {
        mediaRecorderRef.current.stop()
      } catch (e) {
        // ignore
      }
      setIsRecording(false)
    }
  }

  // 保存
  const handleSave = () => {
    if (!currentBlob) {
      setError('保存できる動画がありません')
      return
    }
    const url = URL.createObjectURL(currentBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = `video_${new Date().toISOString().replace(/[:.]/g, '-')}.webm`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // カメラ再初期化
  const handleRetry = async () => {
    setError('')
    setHasPermission(null)
    setIsCameraReady(false)
    // 再初期化
    let triedUser = false
    let stream = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          facingMode: { ideal: 'environment' }
        },
        audio: false
      })
    } catch (err) {
      if (!triedUser) {
        triedUser = true
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1920 },
              height: { ideal: 1080 },
              facingMode: { ideal: 'user' }
            },
            audio: false
          })
        } catch (err2) {
          setHasPermission(false)
          setError(getErrorMessage(err2))
          return
        }
      } else {
        setHasPermission(false)
        setError(getErrorMessage(err))
        return
      }
    }
    streamRef.current = stream
    setHasPermission(true)
    setError('')
    setIsCameraReady(true)
    if (videoRef.current) {
      videoRef.current.srcObject = stream
    }
  }

  // UI
  if (hasPermission === null) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#111',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 18
      }}>
        <div>
          <div style={{
            margin: '0 auto 24px',
            width: 48, height: 48,
            border: '4px solid #e53e3e',
            borderTop: '4px solid transparent',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite'
          }} />
          <div>カメラを初期化中...</div>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      </div>
    )
  }

  if (hasPermission === false) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#111',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        padding: 24
      }}>
        <div style={{
          fontSize: 48,
          color: '#e53e3e',
          marginBottom: 16
        }}>⚠️</div>
        <div style={{ fontWeight: 'bold', fontSize: 22, marginBottom: 12 }}>カメラアクセスが必要です</div>
        <div style={{ color: '#eee', marginBottom: 24 }}>{error}</div>
        <button
          onClick={handleRetry}
          style={{
            background: '#e53e3e',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '12px 32px',
            fontSize: 16,
            cursor: 'pointer'
          }}
        >再試行</button>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: '#111',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* カメラプレビュー */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100vw',
          height: '100vh',
          objectFit: 'cover',
          position: 'absolute',
          top: 0, left: 0,
          zIndex: 1,
          background: '#222'
        }}
      />
      {/* オーバーレイ */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'rgba(0,0,0,0.18)',
        zIndex: 2
      }} />
      {/* ヘッダー */}
      <div style={{
        position: 'absolute',
        top: 0, left: 0, right: 0,
        padding: 16,
        zIndex: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ color: '#fff', fontWeight: 'bold', fontSize: 20 }}>Silence Camera</div>
      </div>
      {/* 録画中RECインジケーター */}
      {isRecording && (
        <div style={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 15,
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}>
          <div style={{
            width: 16, height: 16,
            background: '#e53e3e',
            borderRadius: '50%',
            boxShadow: '0 0 12px #e53e3e, 0 0 24px rgba(229, 62, 62, 0.6), 0 0 36px rgba(229, 62, 62, 0.3)',
            animation: 'rec-pulse 1.5s infinite alternate'
          }} />
          <span style={{ 
            color: '#fff', 
            fontSize: 14, 
            fontWeight: 'bold',
            textShadow: '0 1px 3px rgba(0,0,0,0.8)',
            background: 'rgba(0,0,0,0.7)',
            padding: '4px 8px',
            borderRadius: 6
          }}>REC</span>
          <style>{`@keyframes rec-pulse{from{opacity:1;transform:scale(1)}to{opacity:0.7;transform:scale(1.1)}}`}</style>
        </div>
      )}
      {/* エラーバナー */}
      {error && (
        <div style={{
          position: 'absolute',
          top: 56, left: 0, right: 0,
          zIndex: 20,
          display: 'flex',
          justifyContent: 'center'
        }}>
          <div style={{
            background: '#e53e3e',
            color: '#fff',
            padding: '10px 24px',
            borderRadius: 8,
            fontSize: 16,
            maxWidth: 400,
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
          }}>
            {error}
          </div>
        </div>
      )}
      {/* ボタン群 */}
      <div style={{
        position: 'absolute',
        bottom: 32,
        left: 0, right: 0,
        zIndex: 10,
        display: 'flex',
        justifyContent: 'center',
        gap: 24
      }}>
        <button
          onClick={isRecording ? handleStop : handleStart}
          disabled={!isCameraReady}
          aria-label={isRecording ? '録画停止' : '録画開始'}
          style={{
            minHeight: 44,
            padding: '12px 16px',
            borderRadius: 10,
            background: isRecording ? '#222' : '#e53e3e',
            color: isRecording ? '#e53e3e' : '#fff',
            border: `2px solid ${isRecording ? '#e53e3e' : 'transparent'}`,
            fontSize: 18,
            fontWeight: 'bold',
            boxShadow: '0 2px 12px rgba(0,0,0,0.25)',
            cursor: !isCameraReady ? 'not-allowed' : 'pointer',
            opacity: !isCameraReady ? 0.6 : 1,
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 120
          }}
        >{isRecording ? '録画停止' : '録画開始'}</button>
        <button
          onClick={handleSave}
          disabled={!currentBlob}
          aria-label="動画を保存"
          style={{
            minHeight: 44,
            padding: '12px 16px',
            borderRadius: 10,
            background: currentBlob ? '#222' : '#aaa',
            color: currentBlob ? '#fff' : '#eee',
            border: '2px solid #fff',
            fontSize: 18,
            fontWeight: 'bold',
            boxShadow: '0 2px 12px rgba(0,0,0,0.18)',
            cursor: currentBlob ? 'pointer' : 'not-allowed',
            opacity: currentBlob ? 1 : 0.6,
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 120
          }}
        >保存</button>
      </div>
      {/* 録画済み数 */}
      {recordedBlobs.length > 0 && (
        <div style={{
          position: 'absolute',
          bottom: 32,
          right: 24,
          zIndex: 12,
          background: 'rgba(0,0,0,0.5)',
          color: '#fff',
          padding: '6px 16px',
          borderRadius: 8,
          fontSize: 14
        }}>
          保存済み: {recordedBlobs.length}
        </div>
      )}
      {/* 使用方法 */}
      <div style={{
        position: 'absolute',
        bottom: 120,
        left: 0, right: 0,
        zIndex: 10,
        textAlign: 'center',
        color: '#fff',
        fontSize: 15,
        opacity: 0.8,
        textShadow: '0 1px 4px #000'
      }}>
        <div>「録画開始」で無音録画を開始</div>
        <div>「録画停止」で録画終了、「保存」で動画をダウンロード</div>
      </div>
    </div>
  )
}

export default App
