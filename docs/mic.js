class Input extends AudioWorkletProcessor {
  constructor(){super(); this.data=new Float32Array(1600);this.i=0
    this.port.onmessage=()=>{this.port.postMessage(this.data.slice(0,this.i));this.port.postMessage(null);this.closed=true}
  }
  process(inputs){
    if(this.closed)return false
    const input=inputs[0][0]
    if(input)for(const sample of input){
      this.data[this.i++]=sample
      if(this.i===1600){this.port.postMessage(this.data);this.i=0}
    }
    return true
  }
}
registerProcessor('capture',Input)
