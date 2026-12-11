class DMASimulator {
  constructor() {
    this.ram = new Uint8Array(64);
    this.ioBuffer = new Uint8Array(16);
    this.mode = 'BURST'; // BURST | CYCLE_STEAL | TRANSPARENT
    this.program = [];
    this.resetExecutionState();
  }

  resetExecutionState() {
    this.cpu = {
      pc: 0,
      ir: 'NOP',
      regs: { R0: 0, R1: 0, R2: 0, R3: 0 },
      halted: false,
      stalled: false
    };

    this.dma = {
      mar: 0,
      wcr: 0,
      ctrl: 0, // 0 = IDLE, 1 = IO -> RAM (Read), 2 = RAM -> IO (Write)
      ioPtr: 0,
      dreq: false,
      dack: false,
      hold: false,
      hlda: false
    };

    this.bus = {
      master: 'CPU',
      addr: 0,
      data: 0,
      ctrl: 'IDLE',
      lastRamHighlight: -1,
      lastIoHighlight: -1,
      highlightOwner: null
    };

    this.stats = {
      totalCycles: 0,
      cpuCycles: 0,
      dmaCycles: 0,
      stallCycles: 0,
      history: []
    };

    this.logs = [];
  }

  clearMemory() {
    this.ram.fill(0);
    this.ioBuffer.fill(0);
  }

  writeBulkBuffer(target, startOffset, bytes) {
    const buf = target === 'IO' ? this.ioBuffer : this.ram;
    const maxLen = buf.length;
    let written = 0;
    for (let i = 0; i < bytes.length; i++) {
      const idx = startOffset + i;
      if (idx >= 0 && idx < maxLen) {
        buf[idx] = bytes[i] & 0xFF;
        written++;
      }
    }
    return written;
  }

  loadProgram(program) {
    this.program = program;
    this.resetExecutionState();
  }

  isFinished() {
    return this.cpu.halted && (!this.dma.dreq || this.dma.wcr === 0);
  }

  step() {
    if (this.isFinished()) {
      return { done: true };
    }

    this.stats.totalCycles += 1;
    this.bus.lastRamHighlight = -1;
    this.bus.lastIoHighlight = -1;
    this.bus.highlightOwner = null;

    const nextInstr = !this.cpu.halted && this.cpu.pc < this.program.length
      ? this.program[this.cpu.pc]
      : { op: 'HLT', usesBus: false, text: 'HLT' };

    const dmaPending = this.dma.dreq && this.dma.wcr > 0 && (this.dma.ctrl === 1 || this.dma.ctrl === 2);
    let runDMA = false;

    if (dmaPending) {
      if (this.mode === 'BURST') {
        runDMA = true;
      } else if (this.mode === 'CYCLE_STEAL') {
        if (this.cpu.halted || this.stats.history[this.stats.history.length - 1] !== 'DMA') {
          runDMA = true;
        }
      } else if (this.mode === 'TRANSPARENT') {
        if (this.cpu.halted || !nextInstr.usesBus) {
          runDMA = true;
        }
      }
    }

    if (runDMA) {
      this.executeDMACycle(nextInstr);
    } else {
      this.executeCPUCycle(nextInstr);
    }

    return { done: this.isFinished() };
  }

  executeDMACycle(nextInstr) {
    this.dma.hold = true;
    this.dma.hlda = true;
    this.dma.dack = true;
    this.bus.master = 'DMA';
    this.stats.dmaCycles += 1;
    this.stats.history.push('DMA');

    if (!this.cpu.halted && this.mode !== 'TRANSPARENT') {
      this.cpu.stalled = true;
      this.stats.stallCycles += 1;
    } else {
      this.cpu.stalled = false;
    }

    const addr = this.dma.mar & 0x3F;
    const ioIdx = this.dma.ioPtr & 0x0F;
    let byteVal = 0;

    if (this.dma.ctrl === 1) {
      byteVal = this.ioBuffer[ioIdx];
      this.ram[addr] = byteVal;
      this.bus.ctrl = 'MEMW / IOR';
      this.addLog('DMA', `C${this.stats.totalCycles}: DMA Read IO[0x${ioIdx.toString(16).toUpperCase()}] -> RAM[0x${addr.toString(16).toUpperCase().padStart(2, '0')}] = 0x${byteVal.toString(16).toUpperCase().padStart(2, '0')}`);
    } else {
      byteVal = this.ram[addr];
      this.ioBuffer[ioIdx] = byteVal;
      this.bus.ctrl = 'MEMR / IOW';
      this.addLog('DMA', `C${this.stats.totalCycles}: DMA Write RAM[0x${addr.toString(16).toUpperCase().padStart(2, '0')}] -> IO[0x${ioIdx.toString(16).toUpperCase()}] = 0x${byteVal.toString(16).toUpperCase().padStart(2, '0')}`);
    }

    this.bus.addr = addr;
    this.bus.data = byteVal;
    this.bus.lastRamHighlight = addr;
    this.bus.lastIoHighlight = ioIdx;
    this.bus.highlightOwner = 'DMA';

    if (this.mode === 'TRANSPARENT' && !this.cpu.halted && !nextInstr.usesBus) {
      this.runCPUInstruction(nextInstr, true);
    }

    this.dma.mar = (this.dma.mar + 1) & 0x3F;
    this.dma.ioPtr = (this.dma.ioPtr + 1) & 0x0F;
    this.dma.wcr = Math.max(0, this.dma.wcr - 1);

    if (this.dma.wcr === 0) {
      this.dma.dreq = false;
      this.dma.dack = false;
      this.dma.hold = false;
      this.dma.hlda = false;
      this.cpu.stalled = false;
      this.addLog('SYS', `C${this.stats.totalCycles}: Terminal Count (WCR=0) reached. DMA released system buses.`);
    }
  }

  executeCPUCycle(instr) {
    this.dma.hold = false;
    this.dma.hlda = false;
    this.dma.dack = false;
    this.cpu.stalled = false;
    this.bus.master = 'CPU';
    this.stats.cpuCycles += 1;
    this.stats.history.push('CPU');

    if (this.cpu.halted) {
      this.bus.ctrl = 'HALTED';
      return;
    }

    this.runCPUInstruction(instr, false);
  }

  runCPUInstruction(instr, concurrentWithTransparentDMA) {
    this.cpu.ir = instr.text;
    this.cpu.pc += 1;

    switch (instr.op) {
      case 'MOV':
        this.cpu.regs[instr.dst] = instr.val;
        if (!concurrentWithTransparentDMA) {
          this.bus.ctrl = 'INTERNAL';
          this.bus.data = instr.val;
        }
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} (${instr.dst}=0x${instr.val.toString(16).toUpperCase().padStart(2, '0')})`);
        break;

      case 'ADD': {
        const v2 = instr.src2Reg ? this.cpu.regs[instr.src2Reg] : instr.src2Imm;
        const res = (this.cpu.regs[instr.src1] + v2) & 0xFF;
        this.cpu.regs[instr.dst] = res;
        if (!concurrentWithTransparentDMA) {
          this.bus.ctrl = 'ALU_OP';
          this.bus.data = res;
        }
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} (${instr.dst}=0x${res.toString(16).toUpperCase().padStart(2, '0')})`);
        break;
      }

      case 'SUB': {
        const v2 = instr.src2Reg ? this.cpu.regs[instr.src2Reg] : instr.src2Imm;
        const res = (this.cpu.regs[instr.src1] - v2) & 0xFF;
        this.cpu.regs[instr.dst] = res;
        if (!concurrentWithTransparentDMA) {
          this.bus.ctrl = 'ALU_OP';
          this.bus.data = res;
        }
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} (${instr.dst}=0x${res.toString(16).toUpperCase().padStart(2, '0')})`);
        break;
      }

      case 'LOAD': {
        const val = this.ram[instr.addr];
        this.cpu.regs[instr.dst] = val;
        this.bus.addr = instr.addr;
        this.bus.data = val;
        this.bus.ctrl = 'MEMR';
        this.bus.lastRamHighlight = instr.addr;
        this.bus.highlightOwner = 'CPU';
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} (${instr.dst}=0x${val.toString(16).toUpperCase().padStart(2, '0')})`);
        break;
      }

      case 'STORE': {
        const val = this.cpu.regs[instr.src];
        this.ram[instr.addr] = val;
        this.bus.addr = instr.addr;
        this.bus.data = val;
        this.bus.ctrl = 'MEMW';
        this.bus.lastRamHighlight = instr.addr;
        this.bus.highlightOwner = 'CPU';
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} (RAM[0x${instr.addr.toString(16).toUpperCase().padStart(2, '0')}]=0x${val.toString(16).toUpperCase().padStart(2, '0')})`);
        break;
      }

      case 'OUT': {
        const val = this.cpu.regs[instr.src];
        if (instr.port === 'DMA_ADDR') this.dma.mar = val & 0x3F;
        if (instr.port === 'DMA_CNT') this.dma.wcr = val;
        if (instr.port === 'DMA_CTRL') this.dma.ctrl = val;
        this.bus.data = val;
        this.bus.ctrl = 'IOW (DMA)';
        this.addLog('CPU', `C${this.stats.totalCycles}: ${instr.text} -> ${instr.port}=0x${val.toString(16).toUpperCase()}`);
        break;
      }

      case 'DMA_REQ':
        this.dma.dreq = true;
        this.dma.ioPtr = 0;
        if (!concurrentWithTransparentDMA) this.bus.ctrl = 'DREQ_ASSERT';
        this.addLog('SYS', `C${this.stats.totalCycles}: Peripheral asserted DREQ (${this.dma.wcr} bytes queued in ${this.mode} mode).`);
        break;

      case 'NOP':
        if (!concurrentWithTransparentDMA) this.bus.ctrl = 'NOP';
        this.addLog('CPU', `C${this.stats.totalCycles}: NOP (External buses idle)`);
        break;

      case 'HLT':
      default:
        this.cpu.halted = true;
        if (!concurrentWithTransparentDMA) this.bus.ctrl = 'HLT';
        this.addLog('CPU', `C${this.stats.totalCycles}: CPU Halted (HLT)`);
        break;
    }
  }

  addLog(type, message) {
    this.logs.unshift({ type, message });
    if (this.logs.length > 60) this.logs.pop();
  }
}
