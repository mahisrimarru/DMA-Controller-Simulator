class COAAssembler {
  static parseNumber(token) {
    if (!token) return NaN;
    const clean = token.replace(/[\[\]]/g, '').trim();
    if (/^0x[0-9a-fA-F]+$/.test(clean)) return parseInt(clean, 16);
    if (/^0b[01]+$/.test(clean)) return parseInt(clean.slice(2), 2);
    if (/^[0-9]+$/.test(clean)) return parseInt(clean, 10);
    return NaN;
  }

  static parseRegister(token) {
    const clean = token.trim().toUpperCase();
    if (['R0', 'R1', 'R2', 'R3'].includes(clean)) return clean;
    return null;
  }

  static parseByteStream(raw, format) {
    const text = raw.trim();
    if (!text) return [];
    if (format === 'ASCII') {
      return Array.from(text).map(ch => ch.charCodeAt(0) & 0xFF);
    }
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    return tokens.map(tok => {
      const cleaned = tok.replace(/^0x/i, '');
      const val = format === 'DEC' ? parseInt(tok, 10) : parseInt(cleaned, 16);
      if (isNaN(val) || val < 0 || val > 255) {
        throw new Error(`Invalid byte token '${tok}' for format ${format}`);
      }
      return val & 0xFF;
    });
  }

  static assemble(source) {
    const lines = source.split('\n');
    const program = [];

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const noComment = rawLine.split(';')[0].trim();
      if (!noComment) continue;

      const spaceIdx = noComment.indexOf(' ');
      const op = (spaceIdx === -1 ? noComment : noComment.slice(0, spaceIdx)).toUpperCase();
      const argStr = spaceIdx === -1 ? '' : noComment.slice(spaceIdx + 1);
      const args = argStr ? argStr.split(',').map(a => a.trim()) : [];

      const lineNum = i + 1;

      switch (op) {
        case 'MOV': {
          if (args.length !== 2) throw new Error(`Line ${lineNum}: MOV expects 2 operands`);
          const dst = this.parseRegister(args[0]);
          const val = this.parseNumber(args[1]);
          if (!dst || isNaN(val)) throw new Error(`Line ${lineNum}: Invalid MOV operands`);
          program.push({ op, dst, val: val & 0xFF, usesBus: false, text: noComment });
          break;
        }
        case 'ADD':
        case 'SUB': {
          if (args.length !== 3) throw new Error(`Line ${lineNum}: ${op} expects 3 operands`);
          const dst = this.parseRegister(args[0]);
          const src1 = this.parseRegister(args[1]);
          const src2Reg = this.parseRegister(args[2]);
          const src2Imm = this.parseNumber(args[2]);
          if (!dst || !src1 || (!src2Reg && isNaN(src2Imm))) {
            throw new Error(`Line ${lineNum}: Invalid ${op} operands`);
          }
          program.push({
            op,
            dst,
            src1,
            src2Reg,
            src2Imm: isNaN(src2Imm) ? null : src2Imm & 0xFF,
            usesBus: false,
            text: noComment
          });
          break;
        }
        case 'LOAD': {
          if (args.length !== 2) throw new Error(`Line ${lineNum}: LOAD expects 2 operands`);
          const dst = this.parseRegister(args[0]);
          const addr = this.parseNumber(args[1]);
          if (!dst || isNaN(addr) || addr < 0 || addr > 63) {
            throw new Error(`Line ${lineNum}: LOAD address must be 0x00..0x3F`);
          }
          program.push({ op, dst, addr, usesBus: true, text: noComment });
          break;
        }
        case 'STORE': {
          if (args.length !== 2) throw new Error(`Line ${lineNum}: STORE expects 2 operands`);
          const addr = this.parseNumber(args[0]);
          const src = this.parseRegister(args[1]);
          if (!src || isNaN(addr) || addr < 0 || addr > 63) {
            throw new Error(`Line ${lineNum}: STORE address must be 0x00..0x3F`);
          }
          program.push({ op, addr, src, usesBus: true, text: noComment });
          break;
        }
        case 'OUT': {
          if (args.length !== 2) throw new Error(`Line ${lineNum}: OUT expects port and register`);
          const port = args[0].toUpperCase();
          const src = this.parseRegister(args[1]);
          if (!['DMA_ADDR', 'DMA_CNT', 'DMA_CTRL'].includes(port) || !src) {
            throw new Error(`Line ${lineNum}: Invalid DMA port or register`);
          }
          program.push({ op, port, src, usesBus: true, text: noComment });
          break;
        }
        case 'DMA_REQ': {
          program.push({ op, usesBus: false, text: noComment });
          break;
        }
        case 'NOP': {
          program.push({ op, usesBus: false, text: noComment });
          break;
        }
        case 'HLT': {
          program.push({ op, usesBus: false, text: noComment });
          break;
        }
        default:
          throw new Error(`Line ${lineNum}: Unknown mnemonic '${op}'`);
      }
    }

    return program;
  }
}
