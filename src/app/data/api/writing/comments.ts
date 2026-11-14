import type * as W from '@/app/data/models/writing';
import * as M from '@/app/data/models/writing';
import { writingCall as call, writingVoid, writingQuery as query, writingId as id } from './client';

const post = (postId: number) => `/posts/${id(postId)}`;
const comment = (postId: number, commentId: number) => `${post(postId)}/comments/${id(commentId)}`;
export const likePost = (postId: number): Promise<W.LikeResponse> => call(`${post(postId)}/likes`, 'POST', M.mapLikeResponse, {});
export const unlikePost = (postId: number): Promise<W.LikeResponse> => call(`${post(postId)}/likes`, 'DELETE', M.mapLikeResponse);
export const recordPostRead = (postId: number): Promise<W.ReadResponse> => call(`${post(postId)}/reads`, 'POST', M.mapReadResponse, {});
export const getComments = (postId: number, params?: W.PageParams): Promise<W.Page<W.CommentResponse>> => call(`${post(postId)}/comments${query(params)}`, 'GET', M.mapPage(M.mapCommentResponse));
export const getReplies = (postId: number, commentId: number, params?: W.PageParams): Promise<W.Page<W.CommentResponse>> => call(`${comment(postId, commentId)}/replies${query(params)}`, 'GET', M.mapPage(M.mapCommentResponse));
export const createComment = (postId: number, data: W.CreateCommentRequest): Promise<W.CommentResponse> => call(`${post(postId)}/comments`, 'POST', M.mapCommentResponse, data);
export const deleteComment = (postId: number, commentId: number): Promise<void> => writingVoid(comment(postId, commentId), 'DELETE');
export const hideCommentByAuthor = (postId: number, commentId: number): Promise<W.AuthorHideResponse> => call(`${comment(postId, commentId)}/author-hide`, 'PUT', M.mapAuthorHideResponse, {});
export const restoreCommentByAuthor = (postId: number, commentId: number): Promise<W.AuthorHideResponse> => call(`${comment(postId, commentId)}/author-hide`, 'DELETE', M.mapAuthorHideResponse);
export const getHiddenComments = (postId: number, params?: W.PageParams): Promise<W.Page<W.HiddenCommentResponse>> => call(`/me/posts/${id(postId)}/hidden-comments${query(params)}`, 'GET', M.mapPage(M.mapHiddenCommentResponse));
