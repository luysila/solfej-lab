// Solfej Lab — js/worklet/olcum.js (istek-4 A5)
// AudioWorklet işlemcisi: mikrofon örneklerini ses iş parçacığında toplar ve her `hop` örnekte bir ana iş parçacığına yollar.
// Perde hesabı böylece ekran çiziminden (requestAnimationFrame; telefonda kare atlayabilir) bağımsız, sabit adımlarla yapılır.
// Çıkışa hiçbir şey yazılmaz (sessiz). Yükleme: js/mic.js → attachWorklet.
class OlcumIslemci extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.hop = Math.max(128, options?.processorOptions?.hop || 1024);
    this.buf = new Float32Array(this.hop);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.hop) {
          this.port.postMessage(this.buf, [this.buf.buffer]);   // sahiplik devredilir (kopya yok)
          this.buf = new Float32Array(this.hop);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('solfej-olcum', OlcumIslemci);
