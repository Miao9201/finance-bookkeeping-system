<script setup>
import {computed} from 'vue';
const props=defineProps({modelValue:Number,total:Number,size:{type:Number,default:50}});const emit=defineEmits(['update:modelValue']);
const pages=computed(()=>Math.max(1,Math.ceil(props.total/props.size)));
</script>
<template><div v-if="pages>1" class="pagination actions" aria-label="列表分页"><span>共 {{total}} 条，每页 {{size}} 条 · {{modelValue}} / {{pages}}</span><button class="btn btn-secondary" :disabled="modelValue<=1" @click="emit('update:modelValue',modelValue-1)">上一页</button><button class="btn btn-secondary" :disabled="modelValue>=pages" @click="emit('update:modelValue',modelValue+1)">下一页</button></div></template>
